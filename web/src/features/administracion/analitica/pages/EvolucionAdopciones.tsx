import type { CSSProperties } from 'react';
import PetlyIcon from '../../../../components/PetlyIcon';

export type AdopcionesPorMes = { anio: number; mes: number; total: number };
export type AdopcionesPorMesEspecie = AdopcionesPorMes & { especie: string };
type Rango = { desde: string; hasta: string };

const MESES = new Intl.DateTimeFormat('es-PE', { month: 'short' });
const SERIES = [
  { clave: 'PERRO', etiqueta: 'Perros' },
  { clave: 'GATO', etiqueta: 'Gatos' },
  { clave: 'OTRO', etiqueta: 'Otras especies' },
];
const TOTAL = { clave: 'TOTAL', etiqueta: 'Entregas' };

function mesFecha(fecha: string) {
  const [anio, mes] = fecha.split('-').map(Number);
  return anio * 12 + mes - 1;
}

function mesesDelGrafico(datos: AdopcionesPorMes[], rango: Rango) {
  const meses = datos.map(({ anio, mes }) => anio * 12 + mes - 1);
  const anioActual = new Date().getFullYear();
  const primero = meses[0];
  const ultimo = meses.at(-1);
  const inicio = rango.desde ? mesFecha(rango.desde)
    : primero ?? (rango.hasta ? Math.floor(mesFecha(rango.hasta) / 12) * 12 : anioActual * 12);
  const fin = rango.hasta ? mesFecha(rango.hasta)
    : ultimo ?? Math.floor(inicio / 12) * 12 + 11;
  return fin - inicio < 24 ? Array.from({ length: fin - inicio + 1 }, (_, i) => inicio + i)
    : Array.from(new Set([inicio, ...meses, fin])).sort((a, b) => a - b);
}

export default function EvolucionAdopciones({ datos, desglose, rango }: {
  datos: AdopcionesPorMes[];
  desglose?: AdopcionesPorMesEspecie[];
  rango: Rango;
}) {
  const meses = mesesDelGrafico(datos, rango);
  const totales = new Map(datos.map(item => [item.anio * 12 + item.mes - 1, item.total]));
  const valores = new Map(desglose?.map(item => [
    [item.anio * 12 + item.mes - 1, item.especie].join('-'), item.total,
  ]));
  const hayOtros = desglose?.some(item => item.especie === 'OTRO' && item.total > 0);
  const series = desglose || !datos.length ? SERIES.filter(serie => serie.clave !== 'OTRO' || hayOtros) : [TOTAL];
  const maximo = datos.reduce((actual, item) => Math.max(actual, item.total), 0);
  const paso = Math.max(1, Math.ceil(maximo / 4));
  const intervalos = Math.max(3, Math.ceil(maximo / paso));
  const limite = intervalos * paso;
  const variosAnios = Math.floor(meses[0] / 12) !== Math.floor((meses.at(-1) ?? meses[0]) / 12);

  return <>
    <div className="adoption-monthly__top">
      <div className="adoption-analytics__chart-intro">
        <h3>Adopciones por mes</h3>
        <p className="muted">Cada barra representa mascotas con entrega registrada en ese mes.</p>
      </div>
      <ul className="adoption-monthly__legend" aria-label="Series del gráfico">
        {series.map(serie => <li key={serie.clave} data-serie={serie.clave}>{serie.etiqueta}</li>)}
      </ul>
    </div>

    <div className="adoption-monthly" style={{ '--intervalos': intervalos } as CSSProperties}>
      <div className="adoption-monthly__axis" aria-hidden="true">
        {Array.from({ length: intervalos + 1 }, (_, i) => <span key={i}>{limite - i * paso}</span>)}
      </div>
      <div className="adoption-monthly__scroll" tabIndex={0} role="region" aria-label="Gráfico de entregas por mes">
        <div className="adoption-monthly__months" role="list" aria-label="Adopciones entregadas agrupadas por mes y año"
          style={{ '--meses': meses.length } as CSSProperties}>
          {meses.map(mes => {
            const anio = Math.floor(mes / 12);
            const corto = MESES.format(new Date(2000, mes % 12, 1)).replace('.', '');
            const total = totales.get(mes) ?? 0;
            const barras = series.map(serie => ({
              ...serie,
              valor: serie.clave === 'TOTAL' ? total : valores.get([mes, serie.clave].join('-')) ?? 0,
            }));
            const detalle = desglose ? '. ' + barras.map(barra => barra.etiqueta + ': ' + barra.valor).join(', ') : '';
            const etiqueta = corto + ' ' + anio + ': ' + total + (total === 1 ? ' adopción' : ' adopciones') + detalle;

            return <div className="adoption-monthly__month" key={mes} role="listitem" aria-label={etiqueta}>
              <div className="adoption-monthly__bars" aria-hidden="true">
                {barras.map(barra => <span key={barra.clave} data-serie={barra.clave}
                  title={barra.etiqueta + ': ' + barra.valor}
                  style={{ height: (barra.valor / limite) * 100 + '%' }} />)}
              </div>
              <span className="adoption-monthly__label">{corto}{variosAnios && ' ' + anio}</span>
            </div>;
          })}
        </div>
      </div>
      {datos.length === 0 && <div className="adoption-monthly__empty">
        <span className="adoption-monthly__empty-icon"><PetlyIcon name="calendar" /><PetlyIcon name="paw" /></span>
        <p>Aún no hay adopciones entregadas para mostrar.</p>
      </div>}
    </div>
  </>;
}
