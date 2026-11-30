import hashlib
import hmac
import re
import time
from django.core.files.base import ContentFile
from django.http import FileResponse
from rest_framework.decorators import action

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import permissions, status, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.acceso.models import SolicitudAdopcion, User
from .models import ContratoAdopcion
from .providers import ErrorProveedorFirma, ProveedorNoConfigurado, obtener_adaptador_firma
from .serializers import (ContratoAdopcionSerializer, ConfirmarCodigoFirmaSerializer,
                          EventoProveedorSerializer, SolicitarCodigoFirmaSerializer)
from .models import CodigoFirmaContrato, ConsentimientoFirmaContrato
from .firmas_codigo import emitir_codigo, confirmar_firma
from .services import (
    TerminosContratoNoConfigurados,
    crear_borrador,
    enviar_a_firma,
    sincronizar_version_codigo,
    procesar_evento_proveedor,
)


class ContratoViewSet(viewsets.ReadOnlyModelViewSet):
    """Lectura aislada al adoptante titular y al albergue de la solicitud."""

    serializer_class = ContratoAdopcionSerializer
    permission_classes = [permissions.IsAuthenticated]
    lookup_field = "public_id"

    def get_queryset(self):
        user = self.request.user
        qs = ContratoAdopcion.objects.select_related(
            "solicitud", "solicitud__adoptante", "solicitud__albergue"
        ).prefetch_related("consentimientos")
        if user.is_staff:
            pass
        elif user.rol == User.Rol.ADOPTANTE:
            qs = qs.filter(solicitud__adoptante=user)
        elif user.rol == User.Rol.ALBERGUE and hasattr(user, "albergue"):
            qs = qs.filter(solicitud__albergue=user.albergue)
        else:
            qs = qs.none()
        solicitud_id = self.request.query_params.get("solicitud_id")
        if solicitud_id is not None:
            try:
                solicitud_id = int(solicitud_id)
            except (TypeError, ValueError) as exc:
                raise ValidationError({"solicitud_id": "Debe ser un identificador válido."}) from exc
            if solicitud_id < 1:
                raise ValidationError({"solicitud_id": "Debe ser un identificador válido."})
            qs = qs.filter(solicitud_id=solicitud_id)
        return qs

    @action(detail=True, methods=["post"], url_path="firma/codigo")
    def solicitar_codigo(self, request, public_id=None):
        contrato = self.get_object()
        serializer = SolicitarCodigoFirmaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            registro, enviado = emitir_codigo(
                contrato.pk, request.user,
                reenviar=serializer.validated_data["reenviar"],
                version_hash=serializer.validated_data["version_hash"],
            )
        except DjangoValidationError as exc:
            raise ValidationError({"detail": exc.messages}) from exc
        contrato.refresh_from_db()
        response = Response({
            **ContratoAdopcionSerializer(contrato, context={"request": request}).data,
            "expira_en": registro.vence_en, "version_hash": registro.version_hash,
            "reenviado": enviado, "reenvios_restantes": max(0, 3 - registro.reenvios),
        })
        response["Cache-Control"] = "private, no-store"
        return response

    @action(detail=True, methods=["post"], url_path="firma/confirmar")
    def confirmar_codigo(self, request, public_id=None):
        contrato = self.get_object()
        serializer = ConfirmarCodigoFirmaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            _, contrato = confirmar_firma(contrato.pk, request.user, data["codigo"], data["version_hash"], data["acepta"])
        except DjangoValidationError as exc:
            raise ValidationError({"detail": exc.messages}) from exc
        contrato.refresh_from_db()
        response = Response(ContratoAdopcionSerializer(contrato, context={"request": request}).data)
        response["Cache-Control"] = "private, no-store"
        return response

    @action(detail=True, methods=["get"], url_path="descargar")
    def descargar(self, request, public_id=None):
        contrato = self.get_object()
        if contrato.estado != ContratoAdopcion.Estado.FIRMADO:
            return Response({"detail": "El contrato aún no está firmado por ambas partes."}, status=409)
        if not contrato.documento_firmado:
            return Response({"detail": "El documento firmado todavía no está disponible."}, status=503)
        return FileResponse(
            contrato.documento_firmado.open("rb"), as_attachment=True,
            filename=f"contrato-adopcion-{contrato.solicitud_id}.pdf", content_type="application/pdf",
        )


class GenerarContratoView(APIView):
    """Genera una versión de contrato y la envía al proveedor si está configurado."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, solicitud_id):
        try:
            solicitud = SolicitudAdopcion.objects.select_related("albergue").get(pk=solicitud_id)
        except SolicitudAdopcion.DoesNotExist:
            return Response({"detail": "Solicitud no encontrada."}, status=status.HTTP_404_NOT_FOUND)
        if not request.user.is_staff and not (
            request.user.rol == User.Rol.ALBERGUE
            and solicitud.albergue.usuario_id == request.user.pk
        ):
            return Response({"detail": "Solo el albergue propietario puede generar este contrato."}, status=403)

        existente = ContratoAdopcion.objects.filter(solicitud=solicitud).first()
        modo_firma = existente.modo_firma if existente else request.data.get(
            "modo_firma", ContratoAdopcion.ModoFirma.PROVEEDOR,
        )
        if modo_firma not in ContratoAdopcion.ModoFirma.values:
            return Response({"detail": "Mecanismo de firma no reconocido."}, status=400)
        try:
            contrato, creado = crear_borrador(solicitud.pk, request.user, modo_firma=modo_firma)
        except DjangoValidationError as exc:
            raise ValidationError({"detail": exc.messages}) from exc
        if contrato.modo_firma == ContratoAdopcion.ModoFirma.CODIGO:
            try:
                contrato = sincronizar_version_codigo(contrato.pk)
            except TerminosContratoNoConfigurados as exc:
                contrato.refresh_from_db()
                return Response({
                    "detail": str(exc),
                    "contrato": ContratoAdopcionSerializer(contrato).data,
                }, status=status.HTTP_409_CONFLICT)
            return Response(
                ContratoAdopcionSerializer(contrato).data,
                status=status.HTTP_201_CREATED if creado else status.HTTP_200_OK,
            )
        try:
            contrato = enviar_a_firma(contrato.pk)
        except TerminosContratoNoConfigurados as exc:
            return Response({
                "detail": str(exc),
                "contrato": ContratoAdopcionSerializer(contrato).data,
            }, status=status.HTTP_409_CONFLICT)
        except DjangoValidationError as exc:
            raise ValidationError({"detail": exc.messages}) from exc
        except ProveedorNoConfigurado as exc:
            contrato.refresh_from_db()
            return Response({
                "detail": str(exc),
                "contrato": ContratoAdopcionSerializer(contrato).data,
            }, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except ErrorProveedorFirma as exc:
            contrato.refresh_from_db()
            return Response({
                "detail": str(exc),
                "contrato": ContratoAdopcionSerializer(contrato).data,
            }, status=status.HTTP_502_BAD_GATEWAY)
        return Response(
            ContratoAdopcionSerializer(contrato).data,
            status=status.HTTP_201_CREATED if creado else status.HTTP_200_OK,
        )


class WebhookFirmaView(APIView):
    """Webhook del proveedor protegido con HMAC, ventana temporal e idempotencia."""

    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        secret = settings.CONTRACT_SIGNATURE_WEBHOOK_SECRET
        if not secret:
            return Response({"detail": "Webhook de firma no configurado."}, status=503)
        timestamp = request.headers.get("X-Provider-Timestamp", "")
        signature = request.headers.get("X-Provider-Signature", "").removeprefix("sha256=").lower()
        if not timestamp.isascii() or not timestamp.isdigit():
            return Response({"detail": "Timestamp de firma inválido."}, status=401)
        if not re.fullmatch(r"[0-9a-f]{64}", signature):
            return Response({"detail": "Firma de webhook inválida."}, status=401)
        try:
            epoch = int(timestamp)
        except (TypeError, ValueError):
            return Response({"detail": "Timestamp de firma inválido."}, status=401)
        if abs(time.time() - epoch) > 300:
            return Response({"detail": "Webhook fuera de la ventana temporal permitida."}, status=401)
        signed_content = timestamp.encode("ascii") + b"." + request.body
        expected = hmac.new(secret.encode("utf-8"), signed_content, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected):
            return Response({"detail": "Firma de webhook inválida."}, status=401)

        serializer = EventoProveedorSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = serializer.validated_data
        provider = settings.CONTRACT_SIGNATURE_PROVIDER
        try:
            contrato, creado = procesar_evento_proveedor(
                provider=provider,
                event_id=payload["event_id"],
                document_id=payload["document_id"],
                status=payload["status"],
                payload_sha256=hashlib.sha256(request.body).hexdigest(),
                occurred_at=payload.get("occurred_at"),
            )
        except ContratoAdopcion.DoesNotExist:
            return Response({"detail": "Documento de firma desconocido."}, status=404)
        if contrato.estado == ContratoAdopcion.Estado.FIRMADO and not contrato.documento_firmado:
            try:
                adaptador = obtener_adaptador_firma()
                descargar = getattr(adaptador, "descargar", None)
                if not callable(descargar):
                    return Response({"detail": "El adaptador no permite descargar el contrato firmado."}, status=503)
                pdf = descargar(contrato)
                contrato.documento_firmado.save(f"{contrato.public_id}.pdf", ContentFile(pdf), save=True)
            except (ErrorProveedorFirma, ProveedorNoConfigurado) as exc:
                return Response({"detail": str(exc)}, status=502)
        return Response({
            "accepted": True,
            "duplicate": not creado,
            "contractId": str(contrato.public_id),
            "status": contrato.estado,
        })


class RegistrarEntregaContratoView(APIView):
    """Finaliza la adopción solo tras firmas confirmadas y PDF firmado persistido."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, solicitud_id):
        from django.db import transaction
        from apps.acceso.solicitudes import cambiar_estado_solicitud
        from apps.acceso.serializers import ConfirmarEntregaSerializer

        with transaction.atomic():
            contrato = ContratoAdopcion.objects.select_for_update().select_related(
                "solicitud__albergue"
            ).filter(solicitud_id=solicitud_id).first()
            if contrato is None:
                return Response({"detail": "Contrato no encontrado."}, status=404)
            solicitud = contrato.solicitud
            if request.user.rol != User.Rol.ALBERGUE or solicitud.albergue.usuario_id != request.user.pk:
                return Response({"detail": "Solo el albergue propietario registra la entrega."}, status=403)
            if contrato.estado != ContratoAdopcion.Estado.FIRMADO or not contrato.documento_firmado:
                return Response({"detail": "Se requieren ambas firmas y el documento final antes de la entrega."}, status=409)
            if contrato.modo_firma == ContratoAdopcion.ModoFirma.CODIGO:
                roles = set(ConsentimientoFirmaContrato.objects.filter(
                    contrato=contrato, version_hash=contrato.contenido_sha256,
                ).values_list("rol_firmante", flat=True))
                if roles != set(CodigoFirmaContrato.RolFirmante.values):
                    return Response({"detail": "Falta el consentimiento vigente del adoptante o del responsable del albergue."}, status=409)
            serializer = ConfirmarEntregaSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            try:
                solicitud = cambiar_estado_solicitud(
                    solicitud.pk, SolicitudAdopcion.Estado.ENTREGADA, request.user,
                    entrega_data=serializer.validated_data,
                )
            except DjangoValidationError as exc:
                raise ValidationError({"detail": exc.messages}) from exc
        return Response({"solicitudId": solicitud.pk, "estado": solicitud.estado, "fechaEntrega": solicitud.fecha_entrega})
