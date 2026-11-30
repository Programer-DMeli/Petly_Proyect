import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PetlyIcon, { type PetlyIconName } from '../../../components/PetlyIcon';
import { django, errorMessage, mediaUrl, spring } from '../../../services/http';
import type { AlbergueRank } from '../analitica/pages/RankingAdopciones';
import { adopcionesSimuladas, rankingSimulado } from './simulacionInicio';
import './inicio-admin.css';

type ResumenAdopciones = {
  total_adopciones: number;
  total_albergues: number;
  adopciones_recientes: { id: number; mascota: string; fecha: string; foto: string | null }[];
  albergues: AlbergueRank[];
  mas_adopciones: boolean;
  mas_albergues: boolean;
};
type ResumenUsuarios = {
  total: number;
  recientes: { id: number; nombre: string; creadoEn: string }[];
};
type Consulta<T> = { datos?: T; error?: string; cargando: boolean };

const adopcionesHref = '/administracion/analitica/adopciones';
const numeros = new Intl.NumberFormat('es-PE');
const fechas = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' });

function useResumen<T>(api: typeof spring, ruta: string, intento: number) {
  const solicitud = `${ruta}#${intento}`;
  const [resultado, setResultado] = useState<{ solicitud: string; datos?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    void api<T>(ruta, { signal: controller.signal })
      .then(datos => {
        if (!controller.signal.aborted) setResultado({ solicitud, datos });
      })
      .catch(causa => {
        if (!controller.signal.aborted) {
          setResultado(anterior => ({ solicitud, datos: anterior?.datos, error: errorMessage(causa) }));
        }
      });
    return () => controller.abort();
  }, [api, ruta, solicitud]);
  const cargando = resultado?.solicitud !== solicitud;
  return { datos: resultado?.datos, error: cargando ? undefined : resultado?.error, cargando };
}

function Metrica({ titulo, icono, total, nota }: {
  titulo: string;
  icono: PetlyIconName;
  total: number | string;
  nota?: string;
}) {
  return (
    <div className="admin-home__metric">
      <dt><PetlyIcon name={icono} /> {titulo}</dt>
      <dd className={typeof total === 'number' ? 'admin-home__metric-total' : 'admin-home__metric-status'}>
        {typeof total === 'number' ? numeros.format(total) : total}
      </dd>
      {nota && <dd className="admin-home__metric-note">{nota}</dd>}
    </div>
  );
}

function Tarjeta({ id, titulo, icono, children }: {
  id: string;
  titulo: string;
  icono: PetlyIconName;
  children: ReactNode;
}) {
  return (
    <section className="admin-home__card" aria-labelledby={id}>
      <header className="admin-home__card-heading">
        <h2 id={id}><PetlyIcon name={icono} /> {titulo}</h2>
      </header>
      <div className="admin-home__card-body">{children}</div>
    </section>
  );
}

function ListaDesplazable<T>({ id, consulta, primeros, mas, cargar, clave, children }: {
  id: string;
  consulta: Pick<Consulta<unknown>, 'cargando' | 'error'>;
  primeros: T[];
  mas: boolean;
  cargar: (pagina: number, signal: AbortSignal) => Promise<{ items: T[]; mas: boolean }>;
  clave: (registro: T) => number;
  children: (items: T[]) => ReactNode;
}) {
  const [siguientes, setSiguientes] = useState<T[]>([]);
  const [hayMas, setHayMas] = useState<boolean>();
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const peticion = useRef<AbortController | null>(null);
  const pagina = useRef(2);
  const contenedor = useRef<HTMLDivElement>(null);
  const fin = useRef<HTMLDivElement>(null);
  const quedanRegistros = hayMas ?? mas;

  useEffect(() => () => peticion.current?.abort(), []);

  const avanzar = useCallback(async () => {
    if (!quedanRegistros || peticion.current) return;
    const controller = new AbortController();
    peticion.current = controller;
    setCargando(true);
    setError('');
    try {
      const resultado = await cargar(pagina.current, controller.signal);
      if (controller.signal.aborted) return;
      pagina.current += 1;
      setHayMas(resultado.mas);
      setSiguientes(anteriores => {
        const existentes = new Set([...primeros, ...anteriores].map(clave));
        return [...anteriores, ...resultado.items.filter(item => !existentes.has(clave(item)))];
      });
    } catch (causa) {
      if (!controller.signal.aborted) setError(errorMessage(causa));
    } finally {
      if (!controller.signal.aborted) {
        peticion.current = null;
        setCargando(false);
      }
    }
  }, [cargar, clave, primeros, quedanRegistros]);

  useEffect(() => {
    const root = contenedor.current;
    const objetivo = fin.current;
    if (!root || !objetivo || cargando || error || consulta.cargando || consulta.error) return;
    const observador = new IntersectionObserver(([entrada]) => {
      if (entrada.isIntersecting) void avanzar();
    }, { root });
    observador.observe(objetivo);
    return () => observador.disconnect();
  }, [avanzar, cargando, consulta.cargando, consulta.error, error]);

  return (
    <>
      <div ref={contenedor} className="admin-home__scroll"
        tabIndex={primeros.length && !consulta.cargando && !consulta.error ? 0 : -1}
        role="group" aria-labelledby={id}>
        {consulta.cargando ? <p className="admin-home__status" role="status">Cargando…</p>
          : consulta.error ? <p className="admin-home__status">Información no disponible.</p>
            : primeros.length === 0 ? <p className="admin-home__status">Aún no hay registros.</p>
              : children([...primeros, ...siguientes])}
        {quedanRegistros && <div ref={fin} className="admin-home__scroll-end" aria-hidden="true" />}
      </div>
      {cargando && <p className="admin-home__status" role="status">Cargando más registros…</p>}
      {error && <div className="admin-home__error">
        <p role="alert">No se pudieron cargar más registros. {error}</p>
        <button type="button" className="secondary" onClick={() => void avanzar()}>Reintentar</button>
      </div>}
    </>
  );
}

function Avatar({ foto, icono }: { foto?: string | null; icono: PetlyIconName }) {
  const [fallo, setFallo] = useState(false);
  return (
    <span className="admin-home__avatar" aria-hidden="true">
      {foto && !fallo ? <img src={mediaUrl(foto)} alt="" onError={() => setFallo(true)} />
        : <PetlyIcon name={icono} />}
    </span>
  );
}

export default function InicioAdminPage() {
  const [intento, setIntento] = useState(0);
  const [parametros, setParametros] = useSearchParams();
  const simulacion = parametros.get('simulacion') === '1';
  const adopciones = useResumen<ResumenAdopciones>(django, '/api/acceso/administracion/inicio/', intento);
  const usuarios = useResumen<ResumenUsuarios>(spring, '/api/admin/usuarios/resumen', intento);
  const albergues = simulacion ? rankingSimulado : adopciones.datos?.albergues ?? [];
  const adopcionesRecientes = simulacion ? adopcionesSimuladas : adopciones.datos?.adopciones_recientes ?? [];
  const consultaAdopciones = simulacion ? { cargando: false } : adopciones;
  const vistaAdopciones = `${intento}-${simulacion}`;
  const usuariosRecientes = usuarios.datos?.recientes ?? [];
  const error = adopciones.error || usuarios.error;

  return (
    <section className="admin-home" aria-labelledby="admin-home-title">
      <div className="admin-home__top">
        <header className="admin-home__intro">
          <PetlyIcon name="paw" />
          <div>
            <h1 id="admin-home-title">Bienvenido al Panel de Control</h1>
            <p>Gestiona y cuida a nuestra comunidad Petly</p>
          </div>
          <PetlyIcon name="paw" />
        </header>

        <div className="admin-home__overview">
          <dl className="admin-home__metrics">
            <Metrica titulo="Adopciones" icono="paw"
              total={simulacion ? adopcionesSimuladas.length
                : adopciones.datos?.total_adopciones ?? (adopciones.cargando ? '…' : 'No disponible')}
              nota={simulacion ? 'Entregas simuladas' : 'Entregas confirmadas · Histórico'} />
            <Metrica titulo="Albergues" icono="home"
              total={adopciones.datos?.total_albergues ?? (adopciones.cargando ? '…' : 'No disponible')}
              nota="Albergues registrados" />
            <Metrica titulo="Usuarios" icono="users"
              total={usuarios.datos?.total ?? (usuarios.cargando ? '…' : 'No disponible')}
              nota="Cuentas registradas" />
          </dl>
          <div className="admin-home__demo">
            <button type="button" className="secondary" aria-pressed={simulacion}
              onClick={() => {
                const siguiente = new URLSearchParams(parametros);
                if (simulacion) siguiente.delete('simulacion');
                else siguiente.set('simulacion', '1');
                setParametros(siguiente, { preventScrollReset: true });
              }}>
              Simular adopciones
            </button>
            {simulacion && <p role="status">Datos ficticios en adopciones y ranking.</p>}
          </div>
        </div>

        <div className="admin-home__ranking">
          <Tarjeta id="admin-home-ranking" titulo="Ranking de albergues" icono="trophy">
              <ListaDesplazable key={vistaAdopciones} id="admin-home-ranking" consulta={consultaAdopciones} primeros={albergues}
                mas={!simulacion && adopciones.datos?.mas_albergues === true} clave={item => item.albergue_id}
                cargar={async (pagina, signal) => {
                  const datos = await django<ResumenAdopciones>(
                    `/api/acceso/administracion/inicio/?pagina_ranking=${pagina}`, { signal });
                  return { items: datos.albergues, mas: datos.mas_albergues };
                }}>
                {items => (
                  <ol className="admin-home__rows">
                    {items.map((albergue, index) => (
                      <li key={albergue.albergue_id}>
                        <span className="admin-home__place">{index + 1}</span>
                        <Avatar icono="home" />
                        <div>
                          <strong>{albergue.albergue__nombre}</strong>
                          <span>{numeros.format(albergue.total)} {albergue.total === 1 ? 'adopción' : 'adopciones'}</span>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </ListaDesplazable>
          </Tarjeta>
        </div>

        <section className="admin-home__banner" aria-labelledby="admin-home-banner">
          <div className="admin-home__banner-layout">
            <div className="admin-home__banner-copy">
              <h2 id="admin-home-banner">Construyamos juntos un mundo más pet friendly</h2>
              <p>Cada adopción hace la diferencia.</p>
              <Link className="button" to={adopcionesHref}>
                {simulacion ? 'Ver adopciones reales' : 'Ver adopciones'} <PetlyIcon name="forward" />
              </Link>
            </div>
            <img src="/images/admin-inicio-adopciones.png" width="2172" height="724" alt="" />
          </div>
        </section>
      </div>

      {error && (
        <div className="admin-home__error">
          <p role="alert">No se pudo cargar todo el resumen. {error}</p>
          <button type="button" className="secondary" onClick={() => setIntento(actual => actual + 1)}>Reintentar</button>
        </div>
      )}

      <div className="admin-home__bottom">
        <Tarjeta id="admin-home-adopciones" titulo="Adopciones recientes" icono="paw">
            <ListaDesplazable key={vistaAdopciones} id="admin-home-adopciones" consulta={consultaAdopciones} primeros={adopcionesRecientes}
              mas={!simulacion && adopciones.datos?.mas_adopciones === true} clave={item => item.id}
              cargar={async (pagina, signal) => {
                const datos = await django<ResumenAdopciones>(
                  `/api/acceso/administracion/inicio/?pagina_adopciones=${pagina}`, { signal });
                return { items: datos.adopciones_recientes, mas: datos.mas_adopciones };
              }}>
              {items => (
                <ul className="admin-home__rows">
                  {items.map(item => (
                    <li key={item.id}>
                      <Avatar foto={item.foto} icono="paw" />
                      <div>
                        <strong>{item.mascota}</strong>
                        <time dateTime={item.fecha}>{fechas.format(new Date(item.fecha + 'T12:00:00'))}</time>
                      </div>
                      <span className="admin-home__badge">{simulacion ? 'Simulada' : 'Entrega confirmada'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </ListaDesplazable>
        </Tarjeta>

        <Tarjeta id="admin-home-usuarios" titulo="Usuarios recientes" icono="users">
            <ListaDesplazable key={intento} id="admin-home-usuarios" consulta={usuarios} primeros={usuariosRecientes}
              mas={(usuarios.datos?.total ?? 0) > 3} clave={item => item.id}
              cargar={async (pagina, signal) => {
                const datos = await spring<ResumenUsuarios>(`/api/admin/usuarios/resumen?pagina=${pagina}`, { signal });
                return { items: datos.recientes, mas: datos.total > pagina * 3 };
              }}>
              {items => (
                <ul className="admin-home__rows">
                  {items.map(item => (
                    <li key={item.id}>
                      <Avatar icono="users" />
                      <div>
                        <strong>{item.nombre || 'Cuenta de Petly'}</strong>
                        <time dateTime={item.creadoEn}>{fechas.format(new Date(item.creadoEn))}</time>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </ListaDesplazable>
        </Tarjeta>

        <div className="admin-home__brand">
          <img src="/images/admin-inicio-petly.png" width="1339" height="1174" alt="Petly. Un refugio más feliz" />
        </div>
      </div>
    </section>
  );
}
