import { useEffect, useState } from 'react';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { django, errorMessage } from '../../../../services/http';
import './necesidades-adoptante.css';

type Necesidad = {
  id: number;
  albergue_nombre: string;
  titulo: string;
  descripcion: string;
  cantidad_objetivo: string;
  unidad: string;
  estado: 'ABIERTA' | 'CUBIERTA';
};

type Pagina = Necesidad[] | { results: Necesidad[]; next?: string | null };
const grupos = [
  { estado: 'ABIERTA', titulo: 'Activas' },
  { estado: 'CUBIERTA', titulo: 'Atendidas' },
] as const;

function normalizar(texto: string) {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-PE');
}

function NeedsIcon({ name }: { name: 'search' | 'refresh' }) {
  const path = name === 'search'
    ? 'M21 21l-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z'
    : 'M20 5v6h-6m6 0a8 8 0 1 0-.9 6';
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}

export default function NecesidadesAdoptantePage() {
  const [necesidades, setNecesidades] = useState<Necesidad[]>([]);
  const [vista, setVista] = useState<Necesidad['estado']>('ABIERTA');
  const [busqueda, setBusqueda] = useState('');
  const [revision, setRevision] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function cargar() {
      setCargando(true);
      setError('');
      try {
        const items: Necesidad[] = [];
        let pagina = 1;
        let siguiente = false;
        do {
          const result: Pagina = await django<Pagina>(`/api/necesidades/?incluir_atendidas=1&page=${pagina++}`, { signal });
          if (signal.aborted) return;
          items.push(...(Array.isArray(result) ? result : result.results));
          siguiente = !Array.isArray(result) && Boolean(result.next);
        } while (siguiente);
        setNecesidades(items);
      } catch (cause) {
        if (!signal.aborted) setError(errorMessage(cause));
      } finally {
        if (!signal.aborted) setCargando(false);
      }
    }
    void cargar();
    return () => controller.abort();
  }, [revision]);

  const consulta = normalizar(busqueda.trim());
  const visibles = necesidades.filter(item => item.estado === vista
    && normalizar(`${item.titulo} ${item.albergue_nombre}`).includes(consulta));

  return <section className="adopter-needs" aria-labelledby="adopter-needs-title">
    <header className="adopter-needs__header">
      <span><PetlyIcon name="gift" /></span>
      <div>
        <h1 id="adopter-needs-title">Necesidades de los albergues</h1>
        <p>Consulta los insumos y apoyos que los albergues activos necesitan.</p>
      </div>
    </header>

    <div className="adopter-needs__toolbar">
      <div className="adopter-needs__filters" role="group" aria-label="Filtrar necesidades por estado">
        {grupos.map(({ estado, titulo }) => <button type="button" key={estado}
          aria-pressed={vista === estado} onClick={() => setVista(estado)}>
          {titulo} ({necesidades.filter(item => item.estado === estado).length})
        </button>)}
      </div>
      <label className="adopter-needs__search">
        <NeedsIcon name="search" />
        <input type="search" aria-label="Buscar necesidad o albergue" placeholder="Buscar necesidad o albergue…"
          value={busqueda} onChange={event => setBusqueda(event.target.value)} />
      </label>
      <button type="button" className="secondary adopter-needs__refresh" disabled={cargando} onClick={() => setRevision(value => value + 1)}>
        <NeedsIcon name="refresh" />Actualizar
      </button>
    </div>

    <Feedback error={error} />
    {cargando ? <p role="status">Cargando necesidades…</p> : visibles.length > 0 ? (
      <ul className="adopter-needs__list" aria-label={vista === 'ABIERTA' ? 'Necesidades activas' : 'Necesidades atendidas'}>
        {visibles.map(item => <li key={item.id}>
          <span className="adopter-needs__badge">{vista === 'ABIERTA' ? 'Activa' : 'Atendida'}</span>
          <h2>{item.titulo}</h2>
          {item.descripcion && <p>{item.descripcion}</p>}
          <p><strong>{item.albergue_nombre}</strong> · {item.cantidad_objetivo} {item.unidad}</p>
        </li>)}
      </ul>
    ) : !error && <div className="adopter-needs__empty">
      <div className="adopter-needs__corner adopter-needs__corner--left"><PetlyIcon name="paw" /></div>
      <div className="adopter-needs__corner adopter-needs__corner--right"><PetlyIcon name="paw" /></div>
      <img src="/images/necesidades-albergues.png" alt="" width="1536" height="1024" />
      <div role="status">
        <h2>{consulta ? 'No encontramos necesidades que coincidan con tu búsqueda'
          : vista === 'ABIERTA' ? 'No hay necesidades abiertas por el momento' : 'Aún no hay necesidades atendidas'}</h2>
        <p>{consulta ? 'Prueba con otro nombre de necesidad o albergue.'
          : vista === 'ABIERTA' ? 'Actualmente, los albergues no han publicado nuevas necesidades.'
            : 'Aquí aparecerán las necesidades que los albergues marquen como atendidas.'}</p>
      </div>
    </div>}
  </section>;
}
