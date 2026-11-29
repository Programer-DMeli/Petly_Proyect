import { useEffect, useState } from 'react';
import Feedback from '../../../../components/Feedback';
import { ApiError, django, errorMessage, fetchDjangoFile } from '../../../../services/http';

const tipos = {
  VACUNACION: 'Vacunación',
  ESTERILIZACION: 'Esterilización',
} as const;
type Tipo = keyof typeof tipos;
type Certificado = { tipo: Tipo; validacion: 'PENDIENTE' | 'VERIFICADO' };

function VisorCertificado({ ruta, titulo }: { ruta: string; titulo: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let urlTemporal = '';
    void fetchDjangoFile(ruta, { signal: controller.signal, cache: 'no-store' })
      .then(response => response.blob())
      .then(blob => {
        if (controller.signal.aborted) return;
        if (blob.type !== 'application/pdf') throw new Error('El archivo recibido no es un PDF.');
        urlTemporal = URL.createObjectURL(blob);
        setUrl(urlTemporal);
      })
      .catch(reason => {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      });
    return () => {
      controller.abort();
      if (urlTemporal) URL.revokeObjectURL(urlTemporal);
    };
  }, [ruta]);

  if (error) return <Feedback error={error} />;
  if (!url) return <p role="status">Abriendo certificado…</p>;
  return (
    <>
      <iframe src={url} title={titulo} width="100%" height={420} />
      <a href={url} download={`${titulo}.pdf`}>
        Descargar PDF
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
  const [error, setError] = useState('');
  const base = `/api/mascotas/${mascotaId}/certificados-veterinarios/`;

  useEffect(() => {
    const controller = new AbortController();
    void django<{ certificados: Certificado[] }>(base, { signal: controller.signal, cache: 'no-store' })
      .then(respuesta => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(respuesta.certificados)) throw new Error();
        setCertificados(respuesta.certificados.filter(certificado => Object.hasOwn(tipos, certificado.tipo)));
      })
      .catch(reason => {
        if (controller.signal.aborted || (reason instanceof ApiError && [403, 404].includes(reason.status))) return;
        setError('No se pudieron consultar los certificados.');
      });
    return () => controller.abort();
  }, [base]);

  if (error) return <Feedback error={error} />;
  if (certificados.length === 0) return null;

  return (
    <details className="shelter-pet-certificates">
      <summary>Ver certificados</summary>
      <div className="shelter-pet-certificates__documents">
        {certificados.map(certificado => (
          <CertificadoAdjunto key={certificado.tipo} certificado={certificado} base={base} />
        ))}
      </div>
    </details>
  );
}
