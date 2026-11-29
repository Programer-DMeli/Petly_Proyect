import { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { django, errorMessage } from '../../../../services/http';

const agrupaciones = [
  { valor: 'especie', etiqueta: 'Por especie' },
  { valor: 'raza', etiqueta: 'Por raza' },
  { valor: 'albergue', etiqueta: 'Por albergue' },
] as const;
type Agrupacion = typeof agrupaciones[number]['valor'];
type Conteo = {
  mascotas_ingresadas: number;
  mascotas_entregadas: number;
  tasa_adopcion: number | null;
  dias_promedio: number | null;
};
type Grupo = Conteo & (
  { especie: string; nombre_especie: string; raza: string | null } |
  { albergue_id: number; albergue_nombre: string }
);
export type AlbergueRank = { albergue_id: number; albergue__nombre: string; total: number };
type Ranking = { hasta?: string | null; totales: Conteo; grupos: Grupo[] };
type RankingAnterior = { albergues: AlbergueRank[] };
type Resultado = { consulta: string; datos: Ranking | RankingAnterior } | { consulta: string; error: string };

const numeros = new Intl.NumberFormat('es-PE');
const tasas = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 2 });
const fechas = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'UTC' });

function FechaCorte({ fecha }: { fecha: Ranking['hasta'] }) {
  const fechaValida = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? new Date(fecha) : null;
  return fechaValida && Number.isFinite(fechaValida.getTime()) && fechaValida.toISOString().slice(0, 10) === fecha
    ? <time dateTime={fecha ?? undefined}>{fechas.format(fechaValida)}</time>
    : 'Sin datos';
}

function EntregasPorAlbergue({ albergues }: RankingAnterior) {
  return <>
    <p className="adoption-ranking__cutoff">
      Entregas confirmadas por albergue en el periodo aplicado. La tasa y la permanencia requieren la API actualizada.
    </p>
    {albergues.length === 0 ? (
      <p className="adoption-analytics__empty" role="status">No hay entregas confirmadas en el periodo seleccionado.</p>
    ) : (
      <table className="adoption-ranking__legacy" role="table" aria-label="Entregas por albergue">
        <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">Albergue</th>
          <th scope="col" role="columnheader" aria-sort="descending">Entregadas</th>
        </tr></thead>
        <tbody role="rowgroup">
          {albergues.map(albergue => <tr role="row" key={albergue.albergue_id}>
            <th scope="row" role="rowheader">{albergue.albergue__nombre}</th>
            <td role="cell" data-label="Entregadas">{numeros.format(albergue.total)}</td>
          </tr>)}
        </tbody>
      </table>
    )}
  </>;
}

function Cifras({ conteo }: { conteo: Conteo }) {
  return <>
    <td role="cell" data-label="Ingresadas">{numeros.format(conteo.mascotas_ingresadas)}</td>
    <td role="cell" data-label="Entregadas">{numeros.format(conteo.mascotas_entregadas)}</td>
    <td role="cell" data-label="Tasa de adopción">
      {conteo.tasa_adopcion === null ? 'Sin datos' : tasas.format(conteo.tasa_adopcion / 100)}
    </td>
    <td role="cell" data-label="Permanencia (días)">
      {conteo.dias_promedio === null ? 'Sin datos' : numeros.format(conteo.dias_promedio)}
    </td>
  </>;
}

function FilaGrupo({ grupo, porRaza }: { grupo: Grupo; porRaza: boolean }) {
  return <tr role="row">
    {'albergue_id' in grupo
      ? <th scope="row" role="rowheader">{grupo.albergue_nombre}</th>
      : porRaza ? <>
        <td role="cell" data-label="Especie">{grupo.nombre_especie}</td>
        <th scope="row" role="rowheader">{grupo.raza ?? 'Sin identificar'}</th>
      </> : <th scope="row" role="rowheader">
        <span className="adoption-ranking__group">
          {(grupo.especie === 'PERRO' || grupo.especie === 'GATO') && (
            <span className="adoption-analytics__species-icon" data-especie={grupo.especie} aria-hidden="true" />
          )}
          {grupo.nombre_especie}
        </span>
      </th>}
    <Cifras conteo={grupo} />
  </tr>;
}

export default function RankingAdopciones({ desde, hasta }: { desde: string; hasta: string }) {
  const [search] = useSearchParams();
  const { hash } = useLocation();
  const [agrupacion, setAgrupacion] = useState<Agrupacion>(
    () => agrupaciones.find(opcion => opcion.valor === search.get('agrupacion'))?.valor ?? 'especie',
  );
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const parametros = new URLSearchParams({ agrupacion });
  if (desde) parametros.set('desde', desde);
  if (hasta) parametros.set('hasta', hasta);
  const url = `/api/acceso/analitica/adopciones/ranking/?${parametros}`;
  const consulta = `${url}#${intento}`;

  useEffect(() => {
    if (hash === '#ranking-adopciones') document.getElementById('ranking-adopciones')?.focus();
  }, [hash]);

  useEffect(() => {
    const controller = new AbortController();
    void django<Ranking | RankingAnterior>(url, { signal: controller.signal })
      .then(datos => {
        if (controller.signal.aborted) return;
        if (!datos || typeof datos !== 'object' || ('grupos' in datos
          ? !Array.isArray(datos.grupos) || !datos.totales
          : !Array.isArray(datos.albergues))) {
          throw new Error('No se pudieron leer los datos del ranking.');
        }
        setResultado({ consulta, datos });
      })
      .catch(cause => {
        if (!controller.signal.aborted) setResultado({ consulta, error: errorMessage(cause) });
      });
    return () => controller.abort();
  }, [consulta, url]);

  const actual = resultado?.consulta === consulta ? resultado : null;
  const porRaza = agrupacion === 'raza';

  return <section className="card adoption-ranking" aria-labelledby="ranking-adopciones">
    <header className="adoption-ranking__header">
      <h2 id="ranking-adopciones" tabIndex={-1}><PetlyIcon name="trophy" /> Ranking de adopción</h2>
      <fieldset className="adoption-ranking__choices">
        <legend>Agrupar por</legend>
        <div>
          {agrupaciones.map(opcion => <label key={opcion.valor}>
            <input className="visually-hidden" type="radio" name="ranking-agrupacion"
              checked={agrupacion === opcion.valor} onChange={() => setAgrupacion(opcion.valor)} />
            <span>{opcion.etiqueta}</span>
          </label>)}
        </div>
      </fieldset>
    </header>
    {actual === null ? <p role="status">Cargando ranking de adopción…</p> : 'error' in actual ? <div>
      <Feedback error={actual.error} />
      <button type="button" className="secondary" onClick={() => setIntento(valor => valor + 1)}>Reintentar ranking</button>
    </div> : !('grupos' in actual.datos) ? <EntregasPorAlbergue albergues={actual.datos.albergues} /> : <>
      <p className="adoption-ranking__cutoff">
        De las mascotas ingresadas en el periodo, cuántas se entregaron hasta la fecha de corte.
        {' '}<strong>Fecha de corte:</strong>{' '}
        <FechaCorte fecha={actual.datos.hasta} />.
        {' '}Ordenado de menor a mayor tasa.
      </p>
      {actual.datos.grupos.length === 0 && (
        <p className="adoption-analytics__empty" role="status">Sin datos. No hubo ingresos en el periodo seleccionado.</p>
      )}
      <table role="table" aria-label="Tasas y permanencia por grupo">
        <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">{agrupacion === 'albergue' ? 'Albergue' : 'Especie'}</th>
          {porRaza && <th scope="col" role="columnheader">Raza</th>}
          <th scope="col" role="columnheader">Ingresadas</th>
          <th scope="col" role="columnheader">Entregadas</th>
          <th scope="col" role="columnheader" aria-sort="ascending">Tasa de adopción</th>
          <th scope="col" role="columnheader">Permanencia (días)</th>
        </tr></thead>
        <tbody role="rowgroup">
          {actual.datos.grupos.map(grupo => <FilaGrupo key={'albergue_id' in grupo
            ? grupo.albergue_id : JSON.stringify([grupo.especie, grupo.raza])} grupo={grupo} porRaza={porRaza} />)}
        </tbody>
        <tfoot role="rowgroup"><tr role="row">
          <th scope="row" role="rowheader" colSpan={porRaza ? 2 : 1}>Total</th>
          <Cifras conteo={actual.datos.totales} />
        </tr></tfoot>
      </table>
    </>}
  </section>;
}
