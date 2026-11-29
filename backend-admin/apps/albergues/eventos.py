from django.db import transaction
from django.db.models import Prefetch
from django.urls import reverse
from django.utils import timezone
from rest_framework import serializers, viewsets
from rest_framework.permissions import AllowAny
from rest_framework.exceptions import PermissionDenied, ValidationError
from apps.acceso.models import SolicitudEvento, User
from apps.mascotas.afiches import desactualizado, encolar_evento, plazo_solicitado
from apps.mascotas.models import PedidoAfiche
from .models import Albergue, EventoAdopcion


class EventoSerializer(serializers.ModelSerializer):
    albergue_nombre = serializers.CharField(source="albergue.nombre", read_only=True)
    afiche = serializers.SerializerMethodField()
    afiche_necesario_para = serializers.DateTimeField(required=False, write_only=True)
    class Meta:
        model = EventoAdopcion
        fields = [
            "id", "albergue", "albergue_nombre", "titulo", "descripcion", "inicio", "fin",
            "ubicacion", "contacto_publico", "cancelado", "afiche", "afiche_necesario_para",
        ]
        read_only_fields = ["id", "albergue", "albergue_nombre"]

    def validate(self, attrs):
        if self.instance and "afiche_necesario_para" in attrs:
            raise serializers.ValidationError({"afiche_necesario_para": "Programa la nueva versión desde Preparar Publicaciones."})
        inicio = attrs.get("inicio", getattr(self.instance, "inicio", None))
        fin = attrs.get("fin", getattr(self.instance, "fin", None))
        if inicio and fin and inicio >= fin:
            raise serializers.ValidationError({"fin": "El fin debe ser posterior al inicio."})
        # Cancelar un evento conserva su registro incluso si ya comenzó.
        if inicio and (not self.instance or "inicio" in attrs) and inicio <= timezone.now():
            raise serializers.ValidationError({"inicio": "Publica una fecha y hora futuras."})
        return attrs

    def get_afiche(self, evento):
        ultimos = getattr(evento, "ultimos_afiches", None)
        if ultimos is None:
            ultimos = list(evento.pedidos_afiche.order_by("-pk")[:1])
        if not ultimos:
            return None
        pedido = ultimos[0]
        obsoleto = desactualizado(pedido, evento)
        listo = pedido.estado == PedidoAfiche.Estado.COMPLETADO and pedido.ruta_resultado
        publico = listo and not obsoleto and not evento.cancelado and evento.albergue.activo
        imagen = reverse("afiche-evento-png", args=[pedido.pk]) if publico else None
        if self.context["request"].user.pk == evento.albergue.usuario_id:
            return {"pedido_id": pedido.pk, "estado": pedido.estado, "desactualizado": obsoleto, "png_url": imagen}
        return {"png_url": imagen} if imagen else None


class EventoViewSet(viewsets.ModelViewSet):
    serializer_class = EventoSerializer
    permission_classes = [AllowAny]
    http_method_names = ["get", "post", "patch", "put", "head", "options"]

    def get_queryset(self):
        user = self.request.user
        qs = EventoAdopcion.objects.select_related("albergue").prefetch_related(Prefetch(
            "pedidos_afiche", queryset=PedidoAfiche.objects.order_by("-pk")[:1], to_attr="ultimos_afiches",
        ))
        if user.is_authenticated and user.rol == "ALBERGUE":
            return qs.filter(albergue__usuario=user)
        publicos = qs.filter(albergue__activo=True)
        if self.action == "list" and self.request.query_params.get("historial") == "1":
            return publicos.order_by("inicio", "id")
        return publicos.filter(fin__gte=timezone.now())

    def propietario(self):
        user = self.request.user
        if not user.is_authenticated or user.rol != "ALBERGUE":
            raise PermissionDenied("Solo el albergue propietario puede publicar o editar eventos.")
        try:
            albergue = Albergue.objects.get(usuario=user, activo=True)
        except Albergue.DoesNotExist:
            raise ValidationError({"albergue": "Completa y activa el perfil de tu albergue."})
        return albergue

    @transaction.atomic
    def perform_create(self, serializer):
        horario = serializer.validated_data.pop("afiche_necesario_para", None)
        if horario:
            plazo_solicitado({"necesario_para": horario})
        evento = serializer.save(albergue=self.propietario())
        if evento.cancelado:
            return
        encolar_evento(evento, horario)
        destinatarios = User.objects.filter(
            rol=User.Rol.ADOPTANTE, is_active=True,
        ).order_by("pk").values_list("pk", flat=True)
        for destinatario_id in destinatarios.iterator():
            SolicitudEvento.objects.create(
                destinatario_id=destinatario_id,
                evento_adopcion=evento,
                tipo=SolicitudEvento.Tipo.NUEVO_EVENTO_ADOPCION,
            )

    def perform_update(self, serializer):
        if serializer.instance.albergue_id != self.propietario().pk:
            raise PermissionDenied("No puedes modificar eventos de otro albergue.")
        if serializer.instance.cancelado and serializer.validated_data.get("cancelado") is False:
            raise ValidationError({"cancelado": "Un evento cancelado conserva su estado."})
        serializer.save()
