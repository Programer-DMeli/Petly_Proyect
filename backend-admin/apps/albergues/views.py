"""Vistas de albergues (US-46, US-18)."""
import logging
import urllib.error
from contextlib import contextmanager
from functools import partial

from django.http import FileResponse, Http404
from rest_framework import viewsets, permissions, status, filters
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError
from django.shortcuts import get_object_or_404
from django.db import IntegrityError, transaction, models
from rest_framework.exceptions import APIException
from apps.acceso.authentication import spring_get, AuthorityUnavailable

from .models import Albergue, Infraestructura
from .serializers import (
    AlbergueSerializer,
    AlberguePublicoSerializer,
    AlbergueCreateUpdateSerializer,
    InfraestructuraSerializer,
    InfraestructuraCreateUpdateSerializer,
)

logger = logging.getLogger(__name__)


@contextmanager
def guardar_cambios_albergue():
    storage = Albergue._meta.get_field("foto_perfil").storage
    candidata = None

    def guardar(serializer, **attrs):
        nonlocal candidata
        foto = serializer.validated_data.get("foto_perfil")
        if foto is not None:
            anterior = serializer.instance.foto_perfil.name if serializer.instance else None
            try:
                candidata = storage.save(foto.name, foto)
            except OSError as error:
                fallo = APIException("No se pudo guardar la foto. Inténtalo de nuevo.")
                fallo.status_code = 503
                raise fallo from error
            attrs["foto_perfil"] = candidata
            if anterior:
                transaction.on_commit(partial(storage.delete, anterior), robust=True)
        serializer.save(**attrs)

    try:
        with transaction.atomic():
            yield guardar
    except Exception:
        if candidata:
            try:
                storage.delete(candidata)
            except OSError:
                logger.exception("No se pudo retirar la foto de perfil sin guardar.")
        raise


class IsShelterOwnerOrAdmin(permissions.BasePermission):
    """ADMIN gestiona albergues; ALBERGUE solo modifica su institución."""

    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False
        if request.method in permissions.SAFE_METHODS:
            return request.user.rol in {"ALBERGUE", "ADMIN"}
        return request.user.rol in {"ALBERGUE", "ADMIN"}

    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        return request.user.rol == "ADMIN" or obj.usuario == request.user


class AlbergueViewSet(viewsets.ModelViewSet):
    """CRUD de perfil del albergue."""

    queryset = Albergue.objects.select_related("usuario").prefetch_related("infraestructura").all()
    permission_classes = [permissions.IsAuthenticated, IsShelterOwnerOrAdmin]
    filter_backends = [filters.SearchFilter]
    search_fields = ["nombre", "direccion", "responsable_nombre"]

    def get_serializer_class(self):
        if self.action in ["create", "update", "partial_update"]:
            return AlbergueCreateUpdateSerializer
        return AlbergueSerializer

    def get_queryset(self):
        """ADMIN consulta todos; ALBERGUE consulta solo su institución."""
        if self.action == "publico":
            return self.queryset.filter(activo=True)
        user = self.request.user
        if user.rol == "ADMIN":
            return self.queryset
        return self.queryset.filter(usuario=user)

    @action(detail=True, methods=["get"], url_path="publico", permission_classes=[permissions.AllowAny])
    def publico(self, request, pk=None):
        """Expone solo los datos institucionales destinados a visitantes."""
        albergue = self.get_object()
        return Response(AlberguePublicoSerializer(albergue).data)

    @action(detail=True, methods=["get"], url_path="foto-perfil", permission_classes=[permissions.AllowAny])
    def foto_perfil(self, request, pk=None):
        visibles = models.Q(activo=True)
        if request.user.is_authenticated:
            if request.user.rol == "ADMIN":
                visibles = models.Q()
            elif request.user.rol == "ALBERGUE":
                visibles |= models.Q(usuario=request.user)
        albergue = get_object_or_404(Albergue.objects.filter(visibles), pk=pk)
        if not albergue.foto_perfil:
            raise Http404
        try:
            archivo = albergue.foto_perfil.open("rb")
        except FileNotFoundError as error:
            raise Http404 from error
        return FileResponse(archivo, content_type="image/jpeg", headers={
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        })

    def create(self, request, *args, **kwargs):
        """Override create para retornar serializer de lectura y manejar duplicados."""
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            with guardar_cambios_albergue() as guardar:
                propietario = {} if request.user.rol == "ADMIN" else {"usuario": request.user}
                guardar(serializer, **propietario)
        except IntegrityError as e:
            if any(campo in str(e).lower() for campo in ('usuario', 'propietario_django_id')):
                raise ValidationError({'usuario': 'Ya tienes un albergue registrado.'})
            raise
        read_serializer = AlbergueSerializer(serializer.instance, context={'request': request})
        headers = self.get_success_headers(read_serializer.data)
        return Response(read_serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    def update(self, request, *args, **kwargs):
        es_parcial = kwargs.pop("partial", False)
        with guardar_cambios_albergue() as guardar:
            pk = self.get_object().pk
            instance = get_object_or_404(Albergue.objects.select_for_update(), pk=pk)
            serializer = self.get_serializer(instance, data=request.data, partial=es_parcial)
            serializer.is_valid(raise_exception=True)
            guardar(serializer)
        return Response(AlbergueSerializer(instance, context={"request": request}).data)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        albergue = self.get_object()
        albergue = Albergue.objects.select_for_update().get(pk=albergue.pk)
        if albergue.mascotas.exists():
            error = APIException('Este albergue tiene mascotas. Desactívalo o gestiona sus mascotas antes de eliminarlo.')
            error.status_code = 409
            raise error
        foto = albergue.foto_perfil
        albergue.delete()
        if foto:
            transaction.on_commit(partial(foto.storage.delete, foto.name), robust=True)
        return Response(status=204)

    @action(detail=False, methods=['get'], url_path='cuentas-disponibles')
    def cuentas_disponibles(self, request):
        if request.user.rol != 'ADMIN': return Response({'error':'acceso denegado','campos':{}}, status=403)
        try:
            identities = spring_get('/api/admin/cuentas-albergue', request.headers.get('Authorization'))
        except urllib.error.HTTPError:
            raise AuthorityUnavailable()
        from django.contrib.auth import get_user_model
        technical = set(get_user_model().objects.filter(models.Q(is_staff=True)|models.Q(is_superuser=True)).values_list('usuario_spring_id',flat=True))
        assigned = set(Albergue.objects.values_list('usuario__usuario_spring_id',flat=True))
        return Response([dict(u, asignada=u['id'] in assigned) for u in identities if u['id'] not in technical])

    @action(detail=True, methods=["get", "post"], url_path="infraestructura")
    def infraestructura_list_create(self, request, pk=None):
        """Lista o crea infraestructura del albergue."""
        albergue = self.get_object()

        if request.method == "GET":
            infra = albergue.infraestructura.all()
            serializer = InfraestructuraSerializer(infra, many=True)
            return Response(serializer.data)

        # POST
        serializer = InfraestructuraCreateUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(albergue=albergue)
        return Response(InfraestructuraSerializer(serializer.instance).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["get", "put", "patch", "delete"], url_path="infraestructura/(?P<infra_id>[^/.]+)")
    def infraestructura_detail(self, request, pk=None, infra_id=None):
        """Detalle, actualiza o elimina infraestructura específica."""
        albergue = self.get_object()
        infra = get_object_or_404(Infraestructura, pk=infra_id, albergue=albergue)

        if request.method == "GET":
            serializer = InfraestructuraSerializer(infra)
            return Response(serializer.data)

        if request.method in ["PUT", "PATCH"]:
            partial = request.method == "PATCH"
            serializer = InfraestructuraCreateUpdateSerializer(infra, data=request.data, partial=partial)
            serializer.is_valid(raise_exception=True)
            serializer.save()
            return Response(InfraestructuraSerializer(serializer.instance).data)

        # DELETE
        infra.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=False, methods=["get"], url_path="mi-perfil")
    def mi_perfil(self, request):
        """Devuelve el perfil del albergue del usuario autenticado."""
        albergue = get_object_or_404(Albergue, usuario=request.user)
        serializer = self.get_serializer(albergue)
        return Response(serializer.data)
