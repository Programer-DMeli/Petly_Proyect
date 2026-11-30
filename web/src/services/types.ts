export interface Profile {
  vivienda: string | null;
  horasFuera: number | null;
  presupuesto: number | null;
  tieneNinos: boolean | null;
  tieneOtrasMascotas: boolean | null;
  finalizado: boolean;
  zonaHoraria?: string;
  disponibilidad?: Array<{ id: number; diaSemana: string; horaInicio: string; horaFin: string; descripcion: string }>;
  solicitudesPrevias?: Array<{
    id: number;
    estado: EstadoSolicitudAdopcion;
    fecha_solicitud: string;
    fecha_revision: string | null;
    mascotaNombre: string;
  }>;
}
export interface Pet {
  id: number;
  raza?: string | null;
  nombre: string;
  especie: string;
  tamano: string;
  edadMeses: number | null;
  temperamento: string;
  energia: string;
  descripcion: string;
  albergue: string;
  albergueId: number;
  ubicacion: string;
  estado: string;
  fotografiaUrl: string | null;
  fotografiasAdicionales?: string[];
  sexo?: string | null;
  saludConfirmada?: boolean;
  compatibilidad?: {
    porcentaje: number | null;
    puntaje: number | null;
    cobertura: number;
    datosInsuficientes: boolean;
    mensaje: string;
    versionReglas: string;
    criterios: Array<{ id: string; nombre: string; peso: number; puntaje: number | null; aporte: number | null; explicacion: string }>;
  };
}
export interface SolicitudAdopcion {
  id: number;
  estado: EstadoSolicitudAdopcion;
  fecha_solicitud: string;
  mascota_nombre: string;
  postulante?: number;
  mascota?: number;
  albergue?: number;
}
export interface SeguimientoSolicitud {
  solicitudId: number;
  estadoActual: EstadoSolicitudAdopcion;
  eventos: EventoSeguimientoSolicitud[];
}
export interface ContratoAdopcion {
  public_id: string;
  solicitud_id: number;
  estado: string;
  estado_display: string;
  url_firma: string;
  documento_disponible: boolean;
  generado_en: string;
  firmado_en: string | null;
  error_integracion: string;
  modo_firma?: 'CODIGO' | 'PROVEEDOR';
  version_hash?: string;
  contenido_html?: string;
  snapshot?: Record<string, string>;
  firmas?: { rol: 'ADOPTANTE' | 'ALBERGUE'; parte: string; firmado: boolean; firmante: string; consentido_en: string | null }[];
}

/** Estados de una solicitud de adopción (US-06). */
export type EstadoSolicitudAdopcion =
  | 'PENDIENTE'
  | 'OBSERVADA'
  | 'APROBADA'
  | 'RECHAZADA'
  | 'CANCELADA'
  | 'ENTREGADA';

/** Datos que el adoptante envía para solicitar una mascota. */
export interface CrearSolicitudAdopcion {
  mascotaId: number;
  mensajePostulante?: string;
  respuestasCuestionario?: Record<string, unknown>;
}

/** Respuesta Django de una solicitud persistida. */
export interface SolicitudAdopcion {
  id: number;
  postulante?: number;
  mascota?: number;
  albergue?: number;
  fecha_solicitud: string;
  estado: EstadoSolicitudAdopcion;
  estado_revision_veterinaria?: 'PENDIENTE' | 'APTA' | 'OBSERVADA' | 'RECHAZADA';
  fecha_recojo_programado?: string | null;
}

/** Evento persistido que registra un cambio en el estado de una solicitud (US-08). */
export interface EventoSeguimientoSolicitud {
  id: number;
  tipo: string;
  tipo_display: string;
  estado_anterior: EstadoSolicitudAdopcion | null;
  estado_nuevo: EstadoSolicitudAdopcion | null;
  descripcion: string;
  ocurrido_en: string;
  actor_nombre?: string;
}

/** Historial de estados devuelto por Spring para el adoptante titular. */
export interface SeguimientoSolicitud {
  solicitudId: number;
  estadoActual: EstadoSolicitudAdopcion;
  albergueId: number;
  cerradoEn: string | null;
  fechasClave?: { solicitudCreada?: string | null };
  eventos: EventoSeguimientoSolicitud[];
}

export interface Shelter {
  id: number;
  nombre: string;
  direccion: string;
  descripcion: string;
  foto_url?: string;
  foto_perfil_url?: string | null;
  telefono: string;
  email: string;
  capacidad_maxima: number;
  responsable_nombre: string;
  responsable_email: string;
  responsable_telefono: string;
  infraestructura: Infrastructure[];
  propietario_spring_id: number | null;
  propietario_correo: string;
  activo: boolean;
  sitio_web: string;
  horario_atencion: string;
}
export interface Infrastructure {
  id: number;
  tipo: string;
  nombre: string;
  descripcion: string;
  capacidad: number | null;
  metros_cuadrados: string | null;
  equipamiento: string;
  activo: boolean;
}
export type TipoRegistroClinico = 'VACUNACION' | 'ESTERILIZACION' | 'DESPARASITACION';

export interface RegistroClinico {
  id: number;
  tipo: TipoRegistroClinico;
  fecha: string;
}

export interface AdminPet {
  id: number;
  nombre: string;
  especie: string;
  raza?: string;
  sexo: string;
  tamanio: string;
  temperamento: string;
  energia: string;
  edad_anos: number | null;
  edad_meses: number | null;
  descripcion: string;
  esterilizado: boolean;
  vacunas_al_dia: boolean;
  desparasitado: boolean;
  necesidades_especiales: string;
  estado_salud_general: string;
  alerta_clinica?: string;
  evidencia_vacunacion: string | null;
  evidencia_esterilizacion: string | null;
  registros_clinicos?: RegistroClinico[];
  estado: string;
  foto_principal: string | null;
  edad_texto?: string;
}
export interface Page<T> {
  results: T[];
  next: string | null;
  previous: string | null;
  count: number;
}

export interface PreferenciasNotificacion {
  email: boolean;
  whatsapp: boolean;
  push: boolean;
  configuradas?: boolean;
}

export interface AvisoAdoptante {
  id: number;
  solicitud_alta_id?: number | null;
  evento_adopcion_id?: number | null;
  publicacion_afiche_id?: number | null;
  seguimiento_id?: number | null;
  programado_para?: string | null;
  fecha_limite?: string | null;
  solicitud_id: number | null;
  mascota_id: number | null;
  mascota_nombre: string;
  albergue_nombre: string;
  tipo: string;
  titulo: string;
  mensaje: string;
  descripcion: string;
  estado_nuevo: string;
  estado_actual: string;
  ocurrido_en: string;
  leido_en: string | null;
  codigo_firma?: string | null;
  codigo_firma_vence_en?: string | null;
  codigo_firma_version?: string | null;
}

export interface BandejaAvisosAdoptante extends Page<AvisoAdoptante> {
  no_leidas: number;
}

export interface AvisosLeidosResponse {
  actualizadas: number;
}

export interface AlertaCompatibilidadAlbergue {
  id: number;
  solicitudId: number;
  adoptanteId: number;
  mascotaId: number;
  adoptanteNombre: string;
  mascotaNombre: string;
  porcentaje: number;
  ocurridoEn: string;
  leidoEn: string | null;
}

export interface BandejaCompatibilidadAlbergue {
  results: AlertaCompatibilidadAlbergue[];
  no_leidas: number;
}
