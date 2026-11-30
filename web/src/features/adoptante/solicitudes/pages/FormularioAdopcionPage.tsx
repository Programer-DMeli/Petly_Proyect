import { useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import { django, errorMessage, json, mediaUrl, spring } from '../../../../services/http';
import type { RespuestasAdopcion } from '../../../../services/formularioAdopcion';
import type {
  CrearSolicitudAdopcion,
  Pet,
  Profile,
  SolicitudAdopcion,
} from '../../../../services/types';
import FormularioAdopcion from '../components/FormularioAdopcion';
import './formulario-adopcion.css';

type AccesoFormulario =
  | { pet: Pet; disponible: false }
  | { pet: Pet; disponible: true; perfilFinalizado: boolean; autorizacionActiva: boolean; perfil: Profile };

export default function FormularioAdopcionPage() {
  const { id } = useParams();
  return <SolicitudParaMascota key={id} id={Number(id)} />;
}

function SolicitudParaMascota({ id }: { id: number }) {
  const navigate = useNavigate();
  const detalle = `/adoptante/catalogo/${id}`;
  const idValido = Number.isSafeInteger(id) && id > 0;
  const [acceso, setAcceso] = useState<AccesoFormulario | null>(null);
  const [cargando, setCargando] = useState(idValido);
  const [intento, setIntento] = useState(0);
  const [errorCarga, setErrorCarga] = useState('');
  const [errorEnvio, setErrorEnvio] = useState('');
  const [enviando, setEnviando] = useState(false);
  const envioActivo = useRef(false);
  const cambios = useRef(false);
  const envioExitoso = useRef(false);
  const [iniciales, setIniciales] = useState<RespuestasAdopcion>({});
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    cambios.current && !envioExitoso.current && currentLocation.pathname !== nextLocation.pathname);

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm('Tienes cambios sin guardar. ¿Quieres salir del formulario?')) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
  useEffect(() => {
    const salir = (event: BeforeUnloadEvent) => {
      if (cambios.current && !envioExitoso.current) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', salir);
    return () => window.removeEventListener('beforeunload', salir);
  }, []);

  useEffect(() => {
    if (!idValido) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    async function cargar() {
      setCargando(true);
      setErrorCarga('');
      try {
        const pet = await spring<Pet>(`/api/catalogo/${id}`, options);
        if (pet.estado.trim().toLowerCase() !== 'disponible') {
          if (!controller.signal.aborted) setAcceso({ pet, disponible: false });
          return;
        }
        const [perfil, autorizaciones] = await Promise.all([
          spring<Profile>('/api/perfil', options),
          spring<{ albergueId: number; estado: string }[]>('/api/autorizaciones', options),
        ]);
        try {
          type Identidad = { dni?: string; nombres?: string; apellidos?: string };
          const resultado = await django<Identidad[] | { results: Identidad[] }>('/api/acceso/verificaciones-kyc/', options);
          const identidad = Array.isArray(resultado) ? resultado[0] : resultado.results?.[0];
          if (identidad && !controller.signal.aborted) {
            const nombre = [identidad.nombres, identidad.apellidos].filter(Boolean).join(' ').trim();
            setIniciales({ ...(nombre ? { nombreCompleto: nombre } : {}), ...(identidad.dni ? { dni: identidad.dni } : {}) });
          }
        } catch { /* La identidad es opcional para rellenar el formulario. */ }
        if (!controller.signal.aborted)
          setAcceso({
            pet,
            disponible: true,
            perfilFinalizado: perfil.finalizado,
            perfil,
            autorizacionActiva: autorizaciones.some(
              item => item.albergueId === pet.albergueId && item.estado === 'ACTIVA'
            ),
          });
      } catch (error) {
        if (!controller.signal.aborted) setErrorCarga(errorMessage(error));
      } finally {
        if (!controller.signal.aborted) setCargando(false);
      }
    }
    void cargar();
    return () => controller.abort();
  }, [id, idValido, intento]);

  const puedeEnviar = acceso?.disponible && acceso.perfilFinalizado && acceso.autorizacionActiva;

  async function enviar(respuestas: RespuestasAdopcion) {
    if (!puedeEnviar || envioActivo.current) return;
    envioActivo.current = true;
    setEnviando(true);
    setErrorEnvio('');
    const payload: CrearSolicitudAdopcion = {
      mascotaId: id,
      respuestasCuestionario: respuestas,
    };
    try {
      const solicitud = await spring<SolicitudAdopcion>('/api/solicitudes', {
        method: 'POST',
        body: json(payload),
      });
      envioExitoso.current = true;
      void navigate(`/adoptante/solicitudes/${solicitud.id}`, {
        replace: true,
        state: { recienEnviada: true },
      });
    } catch (error) {
      setErrorEnvio(errorMessage(error));
    } finally {
      envioActivo.current = false;
      setEnviando(false);
    }
  }

  return (
    <section className="card adoption-application">
      <Link to={idValido ? detalle : '/adoptante/catalogo'}>
        {idValido ? 'Volver al detalle' : 'Volver al catálogo'}
      </Link>
      <h1>Formulario de adopción</h1>
      <p>Completa tus datos para solicitar la adopción de tu futuro compañero.</p>
      {!idValido && <Feedback error="La mascota indicada no es válida." />}
      {cargando && <p role="status">Cargando formulario…</p>}
      {errorCarga && (
        <>
          <Feedback error={errorCarga} />
          <button
            type="button"
            className="secondary"
            onClick={() => setIntento(actual => actual + 1)}
          >
            Reintentar
          </button>
        </>
      )}
      {acceso && (
        <>
          {!puedeEnviar && <div className="adoption-pet">
            {acceso.pet.fotografiaUrl && <img src={mediaUrl(acceso.pet.fotografiaUrl)} alt="" />}
            <div>
              <h2>{acceso.pet.nombre}</h2>
              <p>{acceso.pet.albergue}</p>
            </div>
          </div>}
          {!acceso.disponible && (
            <p role="status">Esta mascota no está disponible para solicitudes.</p>
          )}
          {acceso.disponible && !acceso.perfilFinalizado && (
            <p>
              Finaliza tu cuestionario de perfil antes de enviar la solicitud.{' '}
              <Link to="/adoptante/mi-perfil/cuestionario">Completar perfil</Link>
            </p>
          )}
          {acceso.disponible && !acceso.autorizacionActiva && (
            <p>
              Para compartir tus respuestas, autoriza a este albergue.{' '}
              <Link to="/adoptante/mi-perfil/autorizaciones">Gestionar autorización</Link>
            </p>
          )}
          {puedeEnviar && (
            <>
              <FormularioAdopcion
                detalle={detalle}
                mascota={acceso.pet}
                iniciales={iniciales}
                onDirty={() => { cambios.current = true; }}
                enviando={enviando}
                error={errorEnvio}
                onEnviar={respuestas => void enviar(respuestas)}
              />
            </>
          )}
        </>
      )}
    </section>
  );
}
