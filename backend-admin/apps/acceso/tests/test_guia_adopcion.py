from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.acceso.models import ConfirmacionGuiaAdopcion


class GuiaAdopcionTest(TestCase):
    def test_confirma_solo_sus_pasos_manuales_sin_duplicados(self):
        usuarios = get_user_model().objects
        titular = usuarios.create_user(username="guia-titular", rol="ADOPTANTE")
        otro = usuarios.create_user(username="guia-otro", rol="ADOPTANTE")
        albergue = usuarios.create_user(username="guia-albergue", rol="ALBERGUE")
        client = APIClient()
        url = "/api/acceso/guia-adopcion/"

        self.assertIn(client.get(url).status_code, (401, 403))
        client.force_authenticate(titular)
        self.assertEqual(client.get(url).data, {"confirmados": []})
        self.assertEqual(client.put(url, {"paso": "verificacion-identidad"}, format="json").status_code, 400)
        for _ in range(2):
            response = client.put(url, {"paso": "autorizaciones", "adoptante": otro.pk}, format="json")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data, {"confirmados": ["autorizaciones"]})
        self.assertEqual(ConfirmacionGuiaAdopcion.objects.get().adoptante, titular)

        client.force_authenticate(otro)
        self.assertEqual(client.get(url).data, {"confirmados": []})
        client.force_authenticate(albergue)
        self.assertEqual(client.get(url).status_code, 403)
        self.assertEqual(client.put(url, {"paso": "privacidad"}, format="json").status_code, 403)
