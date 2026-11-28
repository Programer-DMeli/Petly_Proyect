import { z } from 'zod';

function edad(max: number) {
  return z.string().refine(
    value => value === '' || (Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= max),
    { error: `Ingresa un número entero entre 0 y ${max}.` }
  );
}

export const mascotaFormulario = z.object({
  nombre: z.string().trim().min(1, 'Ingresa el nombre de la mascota.').max(100),
  especie: z.string(),
  raza: z.string().max(100),
  sexo: z.string(),
  tamanio: z.string(),
  temperamento: z.string(),
  energia: z.string(),
  edad_anos: edad(50),
  edad_meses: edad(11),
  descripcion: z.string(),
  esterilizado: z.boolean(),
  vacunas_al_dia: z.boolean(),
  desparasitado: z.boolean(),
  necesidades_especiales: z.string().max(2000),
  estado_salud_general: z.string().max(2000),
  alerta_clinica: z.string().max(2000),
}).refine(
  values => Number(values.edad_anos) * 12 + Number(values.edad_meses) <= 600,
  { path: ['edad_meses'], error: 'La edad total no puede superar los 50 años.' }
);

export type MascotaFormulario = z.infer<typeof mascotaFormulario>;
