import AdminSectionHeader from '../../../../components/AdminSectionHeader';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import PetlyIcon from '../../../../components/PetlyIcon';
import Feedback from '../../../../components/Feedback';
import { django, downloadDjango, errorMessage } from '../../../../services/http';
import EvolucionAdopciones, { type AdopcionesPorMes, type AdopcionesPorMesEspecie } from './EvolucionAdopciones';
import RankingAdopciones from './RankingAdopciones';
import './analisis-adopciones.css';

type AdopcionesPorEspecie = {
  especie: string;
  nombre: string;
  total: number;
};
type AnaliticaAdopciones = {
  total_adopciones: number;
  por_mes: AdopcionesPorMes[];
  por_mes_especie?: AdopcionesPorMesEspecie[];
  por_especie: AdopcionesPorEspecie[];
};

const API = '/api/acceso/analitica/adopciones/';
const EXPORT_API = '/api/acceso/analitica/adopciones/exportar/';
const FECHAS = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'UTC' });
type RangoFechas = { desde: string; hasta: string };
type FormatoExportacion = 'xlsx' | 'pdf';

function TotalesEspecies({ datos }: { datos: AdopcionesPorEspecie[] }) {
  const especiesVisibles = datos.filter(item => item.especie === 'PERRO' || item.especie === 'GATO');
  if (!especiesVisibles.length) return <p className="adoption-analytics__empty">No hay categorías de especies disponibles.</p>;
  return <dl className="adoption-analytics__species">
    {especiesVisibles.map(item => <div key={item.especie}>
      <dt>
        <span className="adoption-analytics__species-icon" data-especie={item.especie} aria-hidden="true" />
        {item.nombre}
        <span className="adoption-analytics__species-paw" aria-hidden="true"><PetlyIcon name="paw" /></span>
      </dt>
      <dd>{item.total.toLocaleString('es-PE')}</dd>
    </div>)}
  </dl>;
}

function etiquetaFecha(fecha: string, alternativa: string) {
  return fecha ? FECHAS.format(new Date(fecha)) : alternativa;
}

export default function AnaliticaAdopcionesPage() {
  const [datos, setDatos] = useState<AnaliticaAdopciones | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [rangoAplicado, setRangoAplicado] = useState<RangoFechas>({ desde: '', hasta: '' });
  const [descargando, setDescargando] = useState<FormatoExportacion | null>(null);
  const [errorDescarga, setErrorDescarga] = useState('');
  const periodoInvalido = Boolean(desde && hasta && desde > hasta);
  const consultaActual = useRef<AbortController | null>(null);

  const cargar = useCallback(async (rango: RangoFechas) => {
    consultaActual.current?.abort();
    const controller = new AbortController();
    consultaActual.current = controller;
    setLoading(true);
    setDatos(null);
    setError('');
    try {
      const parametros = new URLSearchParams();
      if (rango.desde) parametros.set('desde', rango.desde);
      if (rango.hasta) parametros.set('hasta', rango.hasta);
      const query = parametros.toString();
      const resultado = await django<AnaliticaAdopciones>(query ? `${API}?${query}` : API, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) setDatos(resultado);
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar({ desde: '', hasta: '' });
    return () => consultaActual.current?.abort();
  }, [cargar]);

  async function aplicarRango(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (periodoInvalido) return;
    setErrorDescarga('');
    const rango = { desde, hasta };
    setRangoAplicado(rango);
    await cargar(rango);
  }

  async function descargar(formato: FormatoExportacion) {
    setDescargando(formato);
    setErrorDescarga('');
    try {
      const parametros = new URLSearchParams({ formato });
      if (rangoAplicado.desde) parametros.set('desde', rangoAplicado.desde);
      if (rangoAplicado.hasta) parametros.set('hasta', rangoAplicado.hasta);
      const inicio = rangoAplicado.desde || 'inicio';
      const fin = rangoAplicado.hasta || 'actualidad';
      await downloadDjango(
        `${EXPORT_API}?${parametros.toString()}`,
        `reporte-adopciones-${inicio}-a-${fin}.${formato}`,
      );
    } catch (cause) {
      setErrorDescarga(errorMessage(cause));
    } finally {
      setDescargando(null);
    }
  }

  return <div className="adoption-analytics">
    <AdminSectionHeader
      label="Administración · Impacto de Petly"
      title="Análisis de adopciones"
      description="Consulta las mascotas entregadas, agrupadas por fecha y especie"
      icon="pulse"
    />
    <form className="card adoption-analytics__filters" aria-label="Periodo de adopciones"
      onSubmit={event => void aplicarRango(event)}>
      <div className="adoption-analytics__dates">
        <label htmlFor="analitica-desde">
          <span>Desde</span>
          <input id="analitica-desde" type="date" value={desde} max={hasta || undefined}
            onChange={event => setDesde(event.target.value)} />
        </label>
        <label htmlFor="analitica-hasta">
          <span>Hasta</span>
          <input id="analitica-hasta" type="date" value={hasta} min={desde || undefined}
            aria-invalid={periodoInvalido} aria-describedby={periodoInvalido ? 'periodo-invalido' : undefined}
            onChange={event => setHasta(event.target.value)} />
        </label>
        <button type="submit" disabled={loading || periodoInvalido}>
          <PetlyIcon name="refresh" /> {loading ? 'Actualizando…' : 'Aplicar periodo'}
        </button>
      </div>
      <div className="adoption-analytics__exports" role="group" aria-label="Exportar reporte">
        <button type="button" className="secondary" disabled={loading || !datos || descargando !== null}
          onClick={() => void descargar('xlsx')}>
          <PetlyIcon name="clipboard" /> {descargando === 'xlsx' ? 'Preparando Excel…' : 'Descargar Excel'}
        </button>
        <button type="button" className="secondary" disabled={loading || !datos || descargando !== null}
          onClick={() => void descargar('pdf')}>
          <PetlyIcon name="file" /> {descargando === 'pdf' ? 'Preparando PDF…' : 'Descargar PDF'}
        </button>
      </div>
      {periodoInvalido && <p id="periodo-invalido" className="feedback error" role="alert">
        La fecha inicial debe ser igual o anterior a la final.
      </p>}
    </form>

    <section className="adoption-analytics__summary" aria-label="Resumen de adopciones" aria-live="polite">
      <div className="adoption-analytics__total">
        <span className="adoption-analytics__total-icon"><PetlyIcon name="paw" /></span>
        <p>Total de mascotas entregadas
          <strong>{datos ? datos.total_adopciones.toLocaleString('es-PE') : '—'}</strong>
        </p>
      </div>
      <p className="adoption-analytics__period"><strong>Periodo aplicado:</strong>{' '}
        {etiquetaFecha(rangoAplicado.desde, 'sin fecha inicial')} — {etiquetaFecha(rangoAplicado.hasta, 'sin fecha final')}</p>
      <span className="adoption-analytics__summary-paw" aria-hidden="true"><PetlyIcon name="paw" /></span>
    </section>
    <Feedback error={errorDescarga} />
    {loading ? <p role="status" className="card adoption-analytics__empty">Cargando estadísticas de adopción…</p>
      : error ? <div className="card">
        <Feedback error={error} />
        <button type="button" className="secondary" onClick={() => void cargar(rangoAplicado)}>Reintentar</button>
      </div>
      : datos && <div className="adoption-analytics__charts">
        <section className="card adoption-analytics__chart" aria-labelledby="adopciones-mes-titulo">
          <h2 id="adopciones-mes-titulo"><PetlyIcon name="pulse" /> Evolución</h2>
          <EvolucionAdopciones datos={datos.por_mes} desglose={datos.por_mes_especie} rango={rangoAplicado} />
        </section>
        <section className="card adoption-analytics__chart" aria-labelledby="adopciones-especie-titulo">
          <h2 id="adopciones-especie-titulo"><PetlyIcon name="paw" /> Adopciones por especie</h2>
          <div className="adoption-analytics__chart-intro">
            <p className="muted">El total incluye solo solicitudes con entrega confirmada.</p>
          </div>
          <TotalesEspecies datos={datos.por_especie} />
        </section>
      </div>}
    <RankingAdopciones desde={rangoAplicado.desde} hasta={rangoAplicado.hasta} />
  </div>;
}
