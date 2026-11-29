from django.db.models import OuterRef, Subquery
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.albergues.models import Albergue
from .analitica import contar_mascotas_entregadas, entregas_adopcion
from .analitica_ranking import EsAdministradorRanking, ranking_albergues


class PaginasInicioSerializer(serializers.Serializer):
    pagina_adopciones = serializers.IntegerField(min_value=1, max_value=1_000_000, default=1)
    pagina_ranking = serializers.IntegerField(min_value=1, max_value=1_000_000, default=1)


class InicioAdminView(APIView):
    permission_classes = [IsAuthenticated, EsAdministradorRanking]

    def get(self, request):
        parametros = PaginasInicioSerializer(data=request.query_params)
        parametros.is_valid(raise_exception=True)
        inicio_adopciones = (parametros.validated_data["pagina_adopciones"] - 1) * 3
        inicio_ranking = (parametros.validated_data["pagina_ranking"] - 1) * 5
        entregas = entregas_adopcion()
        ultima_entrega = entregas.filter(mascota_id=OuterRef("mascota_id")).order_by("-fecha_entrega", "-pk")
        recientes = list(
            entregas.filter(pk=Subquery(ultima_entrega.values("pk")[:1]))
            .select_related("mascota")
            .order_by("-fecha_entrega", "-pk")[inicio_adopciones:inicio_adopciones + 4]
        )
        albergues = list(ranking_albergues(entregas)[inicio_ranking:inicio_ranking + 6])
        adopciones = []
        for entrega in recientes[:3]:
            foto = entrega.mascota.foto_principal
            try:
                foto_url = foto.url if foto else None
            except OSError:
                foto_url = None
            adopciones.append({
                "id": entrega.pk,
                "mascota": entrega.mascota.nombre,
                "fecha": entrega.fecha_entrega,
                "foto": foto_url,
            })
        return Response({
            "total_adopciones": contar_mascotas_entregadas(entregas),
            "total_albergues": Albergue.objects.count(),
            "adopciones_recientes": adopciones,
            "albergues": albergues[:5],
            "mas_adopciones": len(recientes) > 3,
            "mas_albergues": len(albergues) > 5,
        })
