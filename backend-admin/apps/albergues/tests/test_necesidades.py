from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.albergues.models import Albergue, NecesidadAlbergue


class NecesidadesTest(TestCase):
    def test_adoptante_puede_consultar_necesidades_atendidas_de_albergues_activos(self):
        usuarios = get_user_model().objects
        adoptante = usuarios.create_user(username="adoptante-necesidades", rol="ADOPTANTE")
        activo = Albergue.objects.create(
            usuario=usuarios.create_user(username="albergue-activo", rol="ALBERGUE"),
            nombre="Albergue activo", direccion="Lima", activo=True,
        )
        inactivo = Albergue.objects.create(
            usuario=usuarios.create_user(username="albergue-inactivo", rol="ALBERGUE"),
            nombre="Albergue inactivo", direccion="Lima", activo=False,
        )
        datos = {"titulo": "Alimento", "cantidad_objetivo": 5, "unidad": "kg"}
        abierta = NecesidadAlbergue.objects.create(albergue=activo, **datos)
        cubierta = NecesidadAlbergue.objects.create(albergue=activo, estado="CUBIERTA", **datos)
        NecesidadAlbergue.objects.create(albergue=inactivo, estado="CUBIERTA", **datos)
        cliente = APIClient()

        def ids(url):
            respuesta = cliente.get(url)
            self.assertEqual(respuesta.status_code, 200)
            datos = respuesta.data
            return {item["id"] for item in (datos["results"] if isinstance(datos, dict) else datos)}

        self.assertEqual(ids("/api/necesidades/?incluir_atendidas=1"), {abierta.id})
        cliente.force_authenticate(adoptante)
        self.assertEqual(ids("/api/necesidades/"), {abierta.id})
        self.assertEqual(ids("/api/necesidades/?incluir_atendidas=1"), {abierta.id, cubierta.id})
