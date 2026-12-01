from contextlib import closing
from io import BytesIO
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import OperationalError, connection
from django.test import TestCase
from django.contrib.auth import get_user_model
from PIL import Image
from rest_framework.test import APIClient
from apps.albergues.models import Albergue
from apps.mascotas.models import Mascota

class AdminCrudTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        # En SQLite de pruebas no se ejecutan las migraciones Flyway de Spring.
        with connection.cursor() as cursor:
            cursor.execute(
                "CREATE TABLE usuarios (id BIGINT PRIMARY KEY, correo VARCHAR(100), "
                "rol VARCHAR(20), cuenta_eliminada BOOLEAN)"
            )
            cursor.executemany("INSERT INTO usuarios VALUES (%s, %s, %s, %s)", [
                (101, "owner@example.test", "ALBERGUE", False),
                (102, "other@example.test", "ALBERGUE", False),
                (103, "adoptante@example.test", "ADOPTANTE", False),
                (104, "eliminada@example.test", "ALBERGUE", True),
            ])

    def setUp(self):
        User = get_user_model()
        self.admin = User.objects.create_user(username='admin', rol='ADMIN')
        self.owner = User.objects.create_user(username='owner', rol='ALBERGUE', usuario_spring_id=101)
        self.other = User.objects.create_user(username='other', rol='ALBERGUE', usuario_spring_id=102)
        self.client = APIClient(); self.client.force_authenticate(self.admin, token='token-test')

    def test_create_edit_delete_and_owner_preserved(self):
        foto = "https://refugio.example.com/fachada.jpg"
        r=self.client.post('/api/albergues/', {
            'nombre':'Refugio nuevo', 'direccion':'Lima', 'capacidad_maxima':30,
            'propietario_spring_id':101, 'foto_url':foto, 'descripcion':'Refugio de animales rescatados.',
        },format='json')
        self.assertEqual(r.status_code,201)
        self.assertEqual(r.data['propietario_spring_id'],101)
        self.assertEqual(r.data['usuario_id'],self.owner.id)
        self.client.force_authenticate(self.owner)
        perfil = self.client.get('/api/albergues/mi-perfil/').data
        self.assertEqual(perfil["foto_url"], foto)
        self.assertEqual(perfil["descripcion"], "Refugio de animales rescatados.")
        self.client.force_authenticate(self.admin, token='token-test')
        self.assertFalse(get_user_model().objects.get(pk=self.owner.pk).has_usable_password())
        pk=r.data['id']
        self.assertEqual(self.client.patch(f'/api/albergues/{pk}/',{'nombre':'Editado','activo':False},format='json').status_code,200)
        self.assertEqual(self.client.get('/api/albergues/?search=Editado').data['count'],1)
        self.assertEqual(self.client.delete(f'/api/albergues/{pk}/').status_code,204)
        self.assertTrue(get_user_model().objects.filter(pk=self.owner.pk).exists())

    def test_admin_creates_inactive_shelter_with_uploaded_photo(self):
        carpeta = self.enterContext(TemporaryDirectory())
        self.enterContext(self.settings(PRIVATE_FILES_ROOT=carpeta))
        contenido = BytesIO()
        Image.new('RGB', (32, 32), 'green').save(contenido, 'PNG')
        response = self.client.post('/api/albergues/', {
            'nombre': 'Refugio nuevo', 'direccion': 'Lima', 'propietario_spring_id': '101',
            'activo': 'false',
            'foto_perfil': SimpleUploadedFile('fachada.png', contenido.getvalue(), content_type='image/png'),
        }, format='multipart')

        self.assertEqual(response.status_code, 201, response.data)
        albergue = Albergue.objects.get(pk=response.data['id'])
        self.assertEqual(albergue.usuario_id, self.owner.id)
        self.assertFalse(albergue.activo)
        self.assertTrue(albergue.foto_perfil.storage.exists(albergue.foto_perfil.name))
        with closing(self.client.get(response.data['foto_perfil_url'])) as foto:
            self.assertEqual(foto.status_code, 200)
            self.assertEqual(foto['Content-Type'], 'image/jpeg')

    def test_duplicate_owner_and_technical_owner_rejected(self):
        Albergue.objects.create(usuario=self.owner,nombre='Existe',direccion='Lima')
        data={'nombre':'Duplicado','direccion':'Lima','propietario_spring_id':101}
        self.assertEqual(self.client.post('/api/albergues/',data,format='json').status_code,400)
        self.other.is_staff=True;self.other.save()
        data['propietario_spring_id']=102
        self.assertEqual(self.client.post('/api/albergues/',data,format='json').status_code,400)

    def test_authority_denies_wrong_role_and_accounts_only_admin(self):
        datos = {'nombre': 'No', 'direccion': 'Lima'}
        for uid in (103, 104, 999):
            with self.subTest(uid=uid):
                self.assertEqual(self.client.post('/api/albergues/', {
                    **datos, 'propietario_spring_id': uid,
                }, format='json').status_code, 400)
        with patch('apps.albergues.serializers.connection.cursor', side_effect=OperationalError(2013)):
            self.assertEqual(self.client.post('/api/albergues/', {
                **datos, 'propietario_spring_id': 101,
            }, format='json').status_code, 503)
        self.assertFalse(Albergue.objects.exists())
        self.client.force_authenticate(self.owner,token='test')
        self.assertEqual(self.client.get('/api/albergues/cuentas-disponibles/').status_code,403)
        self.assertEqual(self.client.post('/api/albergues/',{'nombre':'No','direccion':'Lima','propietario_spring_id':101},format='json').status_code,400)

    def test_delete_with_pets_rejected_and_other_owner_isolated(self):
        albergue=Albergue.objects.create(usuario=self.owner,nombre='Con mascotas',direccion='Lima')
        Mascota.objects.create(albergue=albergue,nombre='Luna',codigo='PROTECTED',especie='PERRO',sexo='POR_EVAL')
        self.assertEqual(self.client.delete(f'/api/albergues/{albergue.pk}/').status_code,409)
        self.assertTrue(Albergue.objects.filter(pk=albergue.pk).exists())
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.patch(f'/api/albergues/{albergue.pk}/',{'nombre':'No'}).status_code,404)

    def test_account_list_flags_linked_accounts(self):
        Albergue.objects.create(usuario=self.owner,nombre='Existe',direccion='Lima')
        r=self.client.get('/api/albergues/cuentas-disponibles/')
        self.assertEqual(r.status_code,200)
        self.assertEqual([v['id'] for v in r.data], [101, 102])
        self.assertEqual([v['asignada'] for v in r.data],[True,False])
