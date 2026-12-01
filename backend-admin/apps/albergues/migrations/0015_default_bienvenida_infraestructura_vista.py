from django.db import migrations


def corregir_default_de_columna_heredada(apps, schema_editor):
    connection = schema_editor.connection
    if connection.vendor != "mysql":
        return

    # La columna existe en bases anteriores y Django no la incluye en los INSERT.
    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s AND COLUMN_NAME = %s
              AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT IS NULL
            """,
            ["albergues", "bienvenida_infraestructura_vista"],
        )
        requiere_default = cursor.fetchone() is not None

    if requiere_default:
        schema_editor.execute(
            "ALTER TABLE albergues ALTER COLUMN bienvenida_infraestructura_vista SET DEFAULT 0"
        )


class Migration(migrations.Migration):
    dependencies = [("albergues", "0014_solicitudalta_foto_perfil")]
    operations = [
        migrations.RunPython(corregir_default_de_columna_heredada, migrations.RunPython.noop, atomic=False),
    ]
