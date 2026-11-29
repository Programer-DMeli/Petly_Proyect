import { z } from 'zod';

export const horaLima = (value: string) => `${value}:00-05:00`;
export const limaLocal = (value: string) =>
  new Date(Date.parse(value) - 5 * 3600000).toISOString().slice(0, 16);
export const campoHorario = z
  .string()
  .refine(
    value => !value || Date.parse(horaLima(value)) > Date.now(),
    'Elige una fecha y hora futuras.'
  );
