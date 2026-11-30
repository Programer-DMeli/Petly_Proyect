import { useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { FavoriteHeart } from '../../../../components/FavoritesProvider';
import { django, errorMessage, json, mediaUrl, spring } from '../../../../services/http';
import type { RespuestasAdopcion } from '../../../../services/formularioAdopcion';
import type {
  CrearSolicitudAdopcion,
  Pet,
  Profile,
  SolicitudAdopcion,
} from '../../../../services/types';
import FormularioAdopcion from '../components/FormularioAdopcion';
import AdopcionEncabezado from '../components/AdopcionEncabezado';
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
  const estadoSolicitud = !acceso?.disponible ? 'no-disponible' : puedeEnviar ? 'lista' : 'pendiente';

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
    <section className="adoption-application" aria-labelledby="adoption-application-title">
      <AdopcionEncabezado id="adoption-application-title" titulo="Formulario de adopción" icono="clipboard"
        descripcion="Completa tus datos para solicitar la adopción de tu futuro compañero."
        enlace={<Link className="adoption-application__back" to={idValido ? detalle : '/adoptante/catalogo'}>
          <PetlyIcon name="left" /> {idValido ? 'Volver al detalle' : 'Volver al catálogo'}
        </Link>} />
      <div className="adoption-application__content">
        {!idValido && <Feedback error="La mascota indicada no es válida." />}
        {cargando && <p role="status">Cargando formulario…</p>}
        {errorCarga && <div className="adoption-application__retry">
          <Feedback error={errorCarga} />
          <button type="button" className="secondary" onClick={() => setIntento(actual => actual + 1)}>
            Reintentar
          </button>
        </div>}
        {acceso && (
          <>
            <section className="adoption-application__summary" aria-labelledby="adoption-application-pet">
              <div className="adoption-application__photo">
                {acceso.pet.fotografiaUrl
                  ? <img src={mediaUrl(acceso.pet.fotografiaUrl)} alt={acceso.pet.nombre} />
                  : <span className="adoption-application__placeholder"><PetlyIcon name="paw" /></span>}
                <FavoriteHeart pet={acceso.pet} />
              </div>
              <div className="adoption-application__pet">
                {acceso.pet.albergue && <span className="adoption-application__shelter"><PetlyIcon name="home" /> Refugio</span>}
                <h2 id="adoption-application-pet">{acceso.pet.nombre}</h2>
                {acceso.pet.albergue && <p className="adoption-application__shelter-name">{acceso.pet.albergue}</p>}
                {acceso.pet.descripcion && <p className="adoption-application__pet-description">
                  <PetlyIcon name="paw" /> {acceso.pet.descripcion}
                </p>}
              </div>
              <div className="adoption-application__status" data-status={estadoSolicitud}>
                <PetlyIcon name="paw" />
                <p>{acceso.disponible ? 'Tu solicitud de adopción' : 'Esta mascota no está disponible para solicitudes.'}</p>
                <strong>
                  <PetlyIcon name={estadoSolicitud === 'lista' ? 'file' : estadoSolicitud === 'pendiente' ? 'clock' : 'info'} />
                  {estadoSolicitud === 'lista' ? 'Lista para completar' : estadoSolicitud === 'pendiente' ? 'Pendiente de completar' : 'No disponible'}
                </strong>
              </div>
            </section>
            {acceso.disponible && !acceso.perfilFinalizado && (
              <aside className="adoption-application__next" aria-labelledby="adoption-application-next">
                <span className="adoption-application__next-icon"><PetlyIcon name="info" /></span>
                <div>
                  <h2 id="adoption-application-next">¿Qué sigue ahora?</h2>
                  <p>Finaliza tu cuestionario de perfil antes de enviar la solicitud.</p>
                </div>
                <Link className="button" to="/adoptante/mi-perfil/cuestionario">
                  <PetlyIcon name="clipboard" /> Completar perfil <PetlyIcon name="right" />
                </Link>
              </aside>
            )}
            {acceso.disponible && !acceso.autorizacionActiva && (
              <div className="adoption-application__authorization">
                <PetlyIcon name="shield" />
                <p>
                  Para compartir tus respuestas, autoriza a este albergue.{' '}
                  <Link to="/adoptante/mi-perfil/autorizaciones">Gestionar autorización</Link>
                </p>
              </div>
            )}
            {puedeEnviar && (
              <FormularioAdopcion
                detalle={detalle}
                albergue={acceso.pet.albergue}
                iniciales={iniciales}
                onDirty={() => { cambios.current = true; }}
                enviando={enviando}
                error={errorEnvio}
                onEnviar={respuestas => void enviar(respuestas)}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}
