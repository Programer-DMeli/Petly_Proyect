export type EventoAdopcion = {
  id: number;
  titulo: string;
  descripcion: string;
  inicio: string;
  fin: string;
  ubicacion: string;
  contacto_publico: string;
  cancelado: boolean;
  albergue_nombre: string;
  afiche?: {
    pedido_id?: number;
    estado?: 'PENDIENTE' | 'RESERVADO' | 'COMPLETADO' | 'FALLIDO';
    desactualizado?: boolean;
    png_url: string | null;
  } | null;
};

export type PaginaEventos = EventoAdopcion[] | { results: EventoAdopcion[]; next?: string | null };

export function estadoEvento(
  evento: EventoAdopcion,
  ahora: number
): 'cancelado' | 'finalizado' | 'activo' | 'programado' {
  if (evento.cancelado) return 'cancelado';
  if (Date.parse(evento.fin) <= ahora) return 'finalizado';
  return Date.parse(evento.inicio) <= ahora ? 'activo' : 'programado';
}
