from django.core.management.base import BaseCommand
from apps.contratos.firmas_codigo import redactar_codigos_vencidos


class Command(BaseCommand):
    help = "Redacta códigos privados de firma que vencieron."

    def handle(self, *args, **options):
        total = redactar_codigos_vencidos()
        self.stdout.write(self.style.SUCCESS(f"Códigos vencidos redactados: {total}"))
