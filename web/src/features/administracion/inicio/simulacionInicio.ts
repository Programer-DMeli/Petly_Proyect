const albergues = [
  'Refugio Bosque de Huellas',
  'Casa Colitas',
  'Refugio Patas del Valle',
  'Hogar Sol y Patas',
  'Refugio Puente Verde',
  'Casa de los Bigotes',
  'Refugio Huellas del Río',
];

const entregas: [mascota: string, albergue: number][] = [
  ['Nala', 0],
  ['Pipo', 1],
  ['Mora', 2],
  ['Lupo', 0],
  ['Canela', 3],
  ['Copito', 4],
  ['Chispa', 1],
  ['Avellana', 5],
  ['Teo', 6],
  ['Nube', 2],
  ['Milo', 0],
  ['Brisa', 1],
];

export const adopcionesSimuladas = entregas.map(([mascota], index) => ({
  id: index + 1,
  mascota,
  fecha: new Date(Date.UTC(2026, 10, 27 - index)).toISOString().slice(0, 10),
  foto: null,
}));

export const rankingSimulado = albergues.map((nombre, index) => ({
  albergue_id: index + 1,
  albergue__nombre: nombre,
  total: entregas.filter(([, albergue]) => albergue === index).length,
})).sort((a, b) => b.total - a.total || a.albergue__nombre.localeCompare(b.albergue__nombre, 'es-PE'));
