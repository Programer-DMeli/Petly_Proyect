import { useEffect, useState } from 'react';
import PetlyIcon from '../../../../components/PetlyIcon';
import { django, fetchDjangoFile } from '../../../../services/http';

const tipos = {
  VACUNACION: 'Vacunación',
  ESTERILIZACION: 'Esterilización',
} as const;
type Tipo = keyof typeof tipos;
type Certificado = { tipo: Tipo; validacion: 'PENDIENTE' | 'VERIFICADO' };

function VisorCertificado({ ruta, titulo }: { ruta: string; titulo: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let urlTemporal = '';
    void fetchDjangoFile(ruta, { signal: controller.signal, cache: 'no-store' })
      .then(response => response.blob())
      .then(async blob => {
        if (blob.type !== 'application/pdf' || !(await blob.slice(0, 5).text()).startsWith('%PDF-')) {
          throw new Error('El archivo recibido no es un PDF.');
        }
        if (controller.signal.aborted) return;
        urlTemporal = URL.createObjectURL(blob);
        setUrl(urlTemporal);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => {
      controller.abort();
      if (urlTemporal) URL.revokeObjectURL(urlTemporal);
    };
  }, [ruta, intento]);

  if (error) return (
    <div className="shelter-pet-certificates__unavailable">
      <p role="status">El certificado no está disponible por el momento.</p>
      <button type="button" className="secondary" onClick={() => {
        setError(false);
        setIntento(actual => actual + 1);
      }}>Volver a intentar</button>
    </div>
  );
  if (!url) return <p role="status">Abriendo certificado…</p>;
  return (
    <>
      <iframe src={url} title={titulo} width="100%" height={420} />
      <a className="button secondary" href={url} download={`${titulo}.pdf`}>
        <PetlyIcon name="download" /> Descargar PDF
      </a>
    </>
  );
}

function CertificadoAdjunto({ certificado, base }: { certificado: Certificado; base: string }) {
  const [abierto, setAbierto] = useState(false);
  const { tipo, validacion } = certificado;
  const titulo = `Certificado de ${tipos[tipo].toLowerCase()}`;

  if (validacion !== 'VERIFICADO') {
    return <p>{titulo} · Firma pendiente de verificación.</p>;
  }

  return (
    <details className="shelter-pet-certificates__document"
      onToggle={event => setAbierto(event.currentTarget.open)}>
      <summary>{titulo}</summary>
      {abierto && <VisorCertificado ruta={`${base}${tipo}/`} titulo={titulo} />}
    </details>
  );
}

export default function CertificadosVeterinarios({ mascotaId }: { mascotaId: number }) {
  const [certificados, setCertificados] = useState<Certificado[]>([]);
  const base = `/api/mascotas/${mascotaId}/certificados-veterinarios/`;

  useEffect(() => {
    const controller = new AbortController();
    void django<{ certificados: Certificado[] }>(base, { signal: controller.signal, cache: 'no-store' })
      .then(respuesta => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(respuesta.certificados)) return;
        setCertificados(respuesta.certificados.filter(certificado => Object.hasOwn(tipos, certificado.tipo)));
      })
      .catch(() => { /* La ficha es utilizable aunque la sección de certificados no esté disponible. */ });
    return () => controller.abort();
  }, [base]);

  if (certificados.length === 0) return null;

  return (
    <details className="shelter-pet-certificates">
      <summary><PetlyIcon name="shield" /> Ver certificados</summary>
      <div className="shelter-pet-certificates__documents">
        {certificados.map(certificado => (
          <CertificadoAdjunto key={certificado.tipo} certificado={certificado} base={base} />
        ))}
      </div>
    </details>
  );
}
