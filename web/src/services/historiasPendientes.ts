import { createContext } from 'react';

export const HistoriasPendientesContext = createContext<(total: number) => void>(() => {});
export const historiasPendientesApi = '/api/contratos/casos-exito/pendientes/';
