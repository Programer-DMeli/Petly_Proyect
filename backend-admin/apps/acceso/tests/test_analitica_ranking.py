from datetime import date
from io import BytesIO

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from openpyxl import load_workbook
from pypdf import PdfReader
from rest_framework.test import APITestCase

from apps.acceso.models import SolicitudAdopcion
from apps.albergues.models import Albergue
from apps.mascotas.models import Mascota


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class RankingAdopcionesTest(APITestCase):
    @classmethod
    def setUpTestData(cls):
        usuarios = get_user_model().objects
        cls.admin = usuarios.create_user(username="ranking-admin", rol="ADMIN")
        cls.responsable = usuarios.create_user(username="ranking-albergue", rol="ALBERGUE")
        cls.adoptante = usuarios.create_user(username="ranking-adoptante", rol="ADOPTANTE")
        cls.albergue = Albergue.objects.create(usuario=cls.responsable, nombre="Refugio", direccion="Lima")

    def setUp(self):
        self.client.force_authenticate(self.admin)
        self.url = reverse("analitica_adopciones_ranking")
        self.filtro = {"desde": "2026-01-01", "hasta": "2026-01-10"}

    def mascota(self, codigo, especie, ingreso, raza=""):
        mascota = Mascota.objects.create(
            albergue=self.albergue, nombre=codigo, codigo=codigo, especie=especie, sexo="HEMBRA", raza=raza,
        )
        Mascota.objects.filter(pk=mascota.pk).update(fecha_ingreso=ingreso)
        return mascota

    def solicitud(self, mascota, entrega, estado="ENTREGADA"):
        return SolicitudAdopcion.objects.create(
            albergue=self.albergue, mascota=mascota, estado=estado, fecha_entrega=entrega,
        )

    def ranking(self, **filtros):
        respuesta = self.client.get(self.url, filtros)
        self.assertEqual(respuesta.status_code, 200, respuesta.data)
        return respuesta.data

    def test_ordena_por_tasa_y_aplica_cohorte_primera_entrega_y_permanencia(self):
        gatos = [self.mascota(f"G-{dia}", "GATO", date(2026, 1, dia)) for dia in (1, 2, 3, 10)]
        perros = [self.mascota(f"P-{dia}", "PERRO", date(2026, 1, dia)) for dia in (1, 2, 5, 10)]
        anterior = self.mascota("G-ANTERIOR", "GATO", date(2025, 12, 31))
        self.mascota("P-POSTERIOR", "PERRO", date(2026, 1, 11))
        self.solicitud(anterior, date(2026, 1, 1))
        self.solicitud(gatos[0], date(2025, 12, 31))  # Anterior al ingreso.
        self.solicitud(gatos[0], date(2026, 1, 5))  # 4 días.
        self.solicitud(gatos[0], date(2026, 1, 8))  # La primera válida tiene prioridad.
        self.solicitud(gatos[1], date(2026, 1, 6), estado="APROBADA")
        self.solicitud(gatos[2], date(2026, 1, 11))  # Posterior al corte.
        self.solicitud(perros[0], date(2026, 1, 2))  # 1 día.
        self.solicitud(perros[1], date(2026, 1, 10))  # 8 días.
        self.solicitud(perros[2], None)

        datos = self.ranking(**self.filtro)
        self.assertEqual(datos["agrupacion"], "especie")
        self.assertEqual((datos["desde"], datos["hasta"]), ("2026-01-01", "2026-01-10"))
        self.assertEqual([
            (grupo["especie"], grupo["mascotas_ingresadas"], grupo["mascotas_entregadas"],
             grupo["tasa_adopcion"], grupo["dias_promedio"])
            for grupo in datos["grupos"]
        ], [("GATO", 4, 1, 25, 4), ("PERRO", 4, 2, 50, 4.5)])
        self.assertEqual(datos["totales"], {
            "mascotas_ingresadas": 8, "mascotas_entregadas": 3, "tasa_adopcion": 37.5, "dias_promedio": 4.3,
        })

        otro_periodo = self.ranking(desde="2026-01-02", hasta="2026-01-03")
        self.assertEqual(otro_periodo["totales"]["mascotas_ingresadas"], 3)
        self.assertEqual(otro_periodo["totales"]["tasa_adopcion"], 0)
        self.assertIsNone(otro_periodo["totales"]["dias_promedio"])

    def test_separa_razas_por_especie_y_ordena_empates_con_muestras_pequenas(self):
        for codigo, especie, raza in (
            ("G1", "GATO", "Común"), ("G2", "GATO", " común  "), ("G3", "GATO", " "),
            ("P1", "PERRO", "Común"), ("P2", "PERRO", "Labrador"),
        ):
            self.mascota(codigo, especie, date(2026, 1, 1), raza)

        datos = self.ranking(agrupacion="raza", **self.filtro)
        self.assertEqual([
            (fila["especie"], fila["raza"], fila["mascotas_ingresadas"]) for fila in datos["grupos"]
        ], [("GATO", None, 1), ("GATO", "Común", 2), ("PERRO", "Común", 1), ("PERRO", "Labrador", 1)])
        for fila in datos["grupos"]:
            self.assertEqual(fila["tasa_adopcion"], 0)
            self.assertIsNone(fila["dias_promedio"])

    def test_por_albergue_aplica_la_misma_cohorte_y_ordena_por_tasa(self):
        responsable = get_user_model().objects.create_user(username="otro-refugio", rol="ALBERGUE")
        otro = Albergue.objects.create(usuario=responsable, nombre="Otro refugio", direccion="Lima")
        historica = self.mascota("P-ANTERIOR", "PERRO", date(2025, 12, 31))
        perro = self.mascota("P-COHORTE", "PERRO", date(2026, 1, 2))
        gato = self.mascota("G-COHORTE", "GATO", date(2026, 1, 3))
        Mascota.objects.filter(pk=gato.pk).update(albergue=otro)
        self.solicitud(historica, date(2026, 1, 3))
        self.solicitud(perro, date(2026, 1, 5))
        SolicitudAdopcion.objects.create(
            mascota=gato, albergue=otro, estado="ENTREGADA", fecha_entrega=date(2026, 1, 11),
        )

        datos = self.ranking(agrupacion="albergue", **self.filtro)
        self.assertEqual(datos["hasta"], "2026-01-10")
        self.assertEqual([
            (fila["albergue_id"], fila["albergue_nombre"], fila["mascotas_ingresadas"],
             fila["mascotas_entregadas"], fila["tasa_adopcion"], fila["dias_promedio"])
            for fila in datos["grupos"]
        ], [(otro.pk, otro.nombre, 1, 0, 0, None), (self.albergue.pk, self.albergue.nombre, 1, 1, 100, 3)])
        self.assertEqual(datos["totales"], self.ranking(**self.filtro)["totales"])
        self.assertEqual(datos["albergues"][0]["total"], 2)

    def test_sin_ingresos_no_hay_tasa_y_sin_hasta_se_usa_hoy(self):
        datos = self.ranking(**self.filtro)
        self.assertEqual(datos["grupos"], [])
        self.assertEqual(datos["totales"], {
            "mascotas_ingresadas": 0, "mascotas_entregadas": 0, "tasa_adopcion": None, "dias_promedio": None,
        })
        self.assertEqual(self.ranking()["hasta"], timezone.localdate().isoformat())

    def test_inicio_admin_usa_entregas_confirmadas_y_el_ranking_de_albergues(self):
        primera = self.mascota("P1", "PERRO", date(2026, 1, 1))
        segunda = self.mascota("G2", "GATO", date(2026, 1, 1))
        pendiente = self.mascota("P3", "PERRO", date(2026, 1, 1))
        self.solicitud(primera, date(2026, 1, 5))
        ultima = self.solicitud(primera, date(2026, 1, 7))
        anterior = self.solicitud(segunda, date(2026, 1, 6))
        self.solicitud(pendiente, date(2026, 1, 8), estado="APROBADA")

        url = reverse("inicio_admin")
        respuesta = self.client.get(url)
        self.assertEqual(respuesta.status_code, 200)
        resumen = respuesta.data
        self.assertEqual(resumen["total_adopciones"], 2)
        self.assertEqual(resumen["total_albergues"], 1)
        self.assertEqual([item["id"] for item in resumen["adopciones_recientes"]], [ultima.pk, anterior.pk])
        self.assertEqual(
            resumen["albergues"],
            [{"albergue_id": self.albergue.pk, "albergue__nombre": self.albergue.nombre, "total": 2}],
        )
        self.assertEqual(self.ranking(agrupacion="albergue")["albergues"], resumen["albergues"])
        self.assertEqual(self.ranking(agrupacion="albergue", hasta="2026-01-05")["albergues"][0]["total"], 1)

        for actor, codigo in ((self.adoptante, 403), (self.responsable, 403), (None, 401)):
            self.client.force_authenticate(actor)
            self.assertEqual(self.client.get(url).status_code, codigo)

    def test_valida_filtros_y_restringe_acceso_a_admin(self):
        for filtro in ({"desde": "ayer"}, {"desde": "2026-01-11", "hasta": "2026-01-10"}, {"agrupacion": "refugio"}):
            with self.subTest(filtro=filtro):
                self.assertEqual(self.client.get(self.url, filtro).status_code, 400)
        for actor, codigo in ((self.responsable, 403), (self.adoptante, 403), (None, 401)):
            with self.subTest(actor=actor):
                self.client.force_authenticate(actor)
                self.assertEqual(self.client.get(self.url).status_code, codigo)

    def test_inicio_admin_permite_leer_mas_entregas_y_albergues(self):
        for numero in range(1, 7):
            cuenta = get_user_model().objects.create_user(username=f"refugio-{numero}", rol="ALBERGUE")
            albergue = Albergue.objects.create(usuario=cuenta, nombre=f"Refugio {numero}", direccion="Lima")
            mascota = Mascota.objects.create(
                albergue=albergue, nombre=f"Mascota {numero}", codigo=f"M-{numero}", especie="GATO",
            )
            SolicitudAdopcion.objects.create(
                albergue=albergue, mascota=mascota, estado="ENTREGADA", fecha_entrega=date(2026, 1, numero),
            )

        url = reverse("inicio_admin")
        inicial = self.client.get(url).data
        siguiente = self.client.get(url, {"pagina_adopciones": 2, "pagina_ranking": 2}).data
        self.assertTrue(inicial["mas_adopciones"])
        self.assertTrue(inicial["mas_albergues"])
        self.assertFalse(siguiente["mas_adopciones"])
        self.assertFalse(siguiente["mas_albergues"])
        self.assertEqual([item["mascota"] for item in siguiente["adopciones_recientes"]],
                         ["Mascota 3", "Mascota 2", "Mascota 1"])
        self.assertEqual([item["albergue__nombre"] for item in siguiente["albergues"]], ["Refugio 6"])
        self.assertEqual(self.client.get(url, {"pagina_ranking": 0}).status_code, 400)

    def test_regresion_analitica_y_exportaciones_se_filtran_por_entrega(self):
        anterior = self.mascota("P-ANTERIOR", "PERRO", date(2025, 12, 31))
        pendiente = self.mascota("G-PENDIENTE", "GATO", date(2026, 1, 1))
        self.solicitud(anterior, date(2026, 1, 1))
        self.solicitud(pendiente, date(2026, 1, 11))
        self.assertEqual(self.ranking(**self.filtro)["totales"]["mascotas_entregadas"], 0)

        resumen = self.client.get(reverse("analitica_adopciones"), self.filtro)
        self.assertEqual(resumen.status_code, 200)
        self.assertEqual(resumen.data["total_adopciones"], 1)
        self.assertEqual(resumen.data["por_mes"], [{"anio": 2026, "mes": 1, "total": 1}])
        self.assertEqual(resumen.data["por_mes_especie"], [
            {"anio": 2026, "mes": 1, "especie": "PERRO", "total": 1},
        ])

        exportar = reverse("analitica_adopciones_exportar")
        xlsx = self.client.get(exportar, {**self.filtro, "formato": "xlsx"})
        self.assertEqual(xlsx.status_code, 200)
        libro = load_workbook(BytesIO(xlsx.content), read_only=True)
        self.addCleanup(libro.close)
        self.assertEqual(libro["Resumen"]["B4"].value, 1)
        self.assertEqual(libro["Por mes"]["C2"].value, 1)

        pdf = self.client.get(exportar, {**self.filtro, "formato": "pdf"})
        self.assertEqual(pdf.status_code, 200)
        texto = "\n".join(pagina.extract_text() for pagina in PdfReader(BytesIO(pdf.content)).pages)
        self.assertIn("Periodo de entrega: 01/01/2026 al 10/01/2026", texto)
        self.assertIn("Total de adopciones entregadas: 1", texto)
