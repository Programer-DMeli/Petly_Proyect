from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import ConfirmacionGuiaAdopcion, User


class ConfirmacionGuiaSerializer(serializers.Serializer):
    paso = serializers.ChoiceField(choices=ConfirmacionGuiaAdopcion.Paso.choices)


class GuiaAdopcionView(APIView):
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if request.user.rol != User.Rol.ADOPTANTE:
            raise PermissionDenied("La guía está disponible para cuentas de adoptante.")

    def get(self, request):
        pasos = ConfirmacionGuiaAdopcion.objects.filter(adoptante=request.user).values_list("paso", flat=True)
        return Response({"confirmados": sorted(pasos)})

    def put(self, request):
        serializer = ConfirmacionGuiaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ConfirmacionGuiaAdopcion.objects.get_or_create(adoptante=request.user, **serializer.validated_data)
        return self.get(request)
