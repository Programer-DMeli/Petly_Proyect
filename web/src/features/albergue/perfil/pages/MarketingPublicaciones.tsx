import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import {
  aprobarIdea,
  listarIdeas,
  sugerirIdea,
  type IdeaPublicacion,
  type Publicacion,
} from '../../../../services/afichesApi';
import { errorMessage } from '../../../../services/http';
import type { Page } from '../../../../services/types';
import ShelterFormCard from '../ShelterFormCard';
import { campoHorario, horaLima, limaLocal } from './publicacionesHorario';

const categorias = { EDUCATIVA: 'Educativa', MOTIVADORA: 'Motivadora', ADOPCION: 'Adopción' };
const ideaSchema = z.object({
  categoria: z.enum(['EDUCATIVA', 'MOTIVADORA', 'ADOPCION']),
  tema: z.string().trim().max(150),
});
const aprobarSchema = z.object({
  titulo: z.string().trim().min(1, 'Escribe un título.').max(75),
  texto_redes: z.string().trim().min(1, 'Escribe el texto para redes.').max(1000),
  llamada_accion: z.string().trim().min(1, 'Escribe una llamada a la acción.').max(70),
  necesario_para: campoHorario.refine(Boolean, 'Indica cuándo necesitas el post.'),
});

function EditorIdea({
  idea,
  abrir,
}: {
  idea: IdeaPublicacion;
  abrir: (pedido: Publicacion) => void;
}) {
  const [error, setError] = useState('');
  const enviando = useRef(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(aprobarSchema),
    defaultValues: {
      titulo: idea.titulo,
      texto_redes: idea.texto_redes,
      llamada_accion: idea.llamada_accion,
      necesario_para: limaLocal(idea.necesario_para),
    },
  });
  const aprobar = handleSubmit(async values => {
    if (enviando.current) return;
    enviando.current = true;
    setError('');
    try {
      abrir(
        await aprobarIdea(idea.id, { ...values, necesario_para: horaLima(values.necesario_para) })
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      enviando.current = false;
    }
  });

  function campo(
    nombre: keyof z.infer<typeof aprobarSchema>,
    etiqueta: string,
    maxLength?: number
  ) {
    const id = `idea-${idea.id}-${nombre}`;
    const mensaje = errors[nombre]?.message;
    const props = {
      id,
      required: true,
      maxLength,
      ...register(nombre),
      'aria-invalid': Boolean(mensaje),
      'aria-describedby': mensaje ? `${id}-error` : undefined,
    };
    return (
      <div>
        <label htmlFor={id}>{etiqueta}</label>
        {nombre === 'texto_redes' ? (
          <textarea {...props} rows={7} />
        ) : (
          <input {...props} type={nombre === 'necesario_para' ? 'datetime-local' : 'text'} />
        )}
        {mensaje && (
          <p id={`${id}-error`} role="alert" className="publicaciones__error-campo">
            {mensaje}
          </p>
        )}
      </div>
    );
  }
  return (
    <form onSubmit={event => void aprobar(event)} className="publicaciones__marketing-form">
      <h2>Revisar idea {categorias[idea.categoria].toLowerCase()}</h2>
      <ShelterFormCard title="Contenido de la idea" icon="file" heading="h3">
        {campo('titulo', 'Título del post', 75)}
        {campo('texto_redes', 'Texto para redes sociales', 1000)}
        {campo('llamada_accion', 'Llamada a la acción', 70)}
      </ShelterFormCard>
      <ShelterFormCard title="Programación" icon="calendar" heading="h3">
        {campo('necesario_para', 'Necesario para (hora de Lima)')}
      </ShelterFormCard>
      <Feedback error={error} />
      <button type="submit" disabled={isSubmitting}>
        <PetlyIcon name="check" /> {isSubmitting ? 'Aprobando…' : 'Aprobar y programar'}
      </button>
    </form>
  );
}

export default function MarketingPublicaciones({
  abrir,
}: {
  abrir: (pedido: Publicacion) => void;
}) {
  const [lista, setLista] = useState<Page<IdeaPublicacion> | null>(null);
  const [idea, setIdea] = useState<IdeaPublicacion | null>(null);
  const [pagina, setPagina] = useState(1);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const enviando = useRef(false);
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<z.infer<typeof ideaSchema>>({
    resolver: zodResolver(ideaSchema),
    defaultValues: { categoria: 'EDUCATIVA', tema: '' },
  });

  useEffect(() => {
    const controller = new AbortController();
    void listarIdeas(pagina, controller.signal)
      .then(respuesta => {
        if (!controller.signal.aborted) setLista(respuesta);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      });
    return () => controller.abort();
  }, [pagina, revision]);

  const generar = handleSubmit(async ({ categoria, tema }) => {
    if (enviando.current) return;
    enviando.current = true;
    setError('');
    try {
      setIdea(await sugerirIdea(categoria, tema));
      setPagina(1);
      setRevision(numero => numero + 1);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      enviando.current = false;
    }
  });

  return (
    <div className="publicaciones__columnas publicaciones__marketing">
      <section className="publicaciones__bandeja" aria-labelledby="marketing-titulo">
        <h2 id="marketing-titulo" className="publicaciones__titulo-seccion">
          <PetlyIcon name="sparkle" /> Proponer una idea
        </h2>
        <form onSubmit={event => void generar(event)} className="publicaciones__marketing-form">
          <label>
            Tipo de publicación
            <select {...register('categoria')}>
              {Object.entries(categorias).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tema (opcional)
            <input
              {...register('tema')}
              maxLength={150}
              placeholder="Ej. Preparar la llegada de un gato"
            />
          </label>
          <button type="submit" disabled={isSubmitting}>
            <PetlyIcon name="sparkle" /> {isSubmitting ? 'Consultando a Gemini…' : 'Sugerir idea'}
          </button>
          <Feedback error={error} />
        </form>
        {!!lista?.results.length && (
          <ul aria-label="Ideas por aprobar">
            {lista.results.map(item => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={idea?.id === item.id ? 'true' : undefined}
                  onClick={() => setIdea(item)}
                >
                  <strong>{item.titulo}</strong>
                </button>
              </li>
            ))}
          </ul>
        )}
        {(lista?.previous || lista?.next) && (
          <div className="publicaciones__acciones">
            <button
              type="button"
              className="secondary"
              disabled={!lista.previous}
              onClick={() => setPagina(pagina - 1)}
            >
              Anterior
            </button>
            <button
              type="button"
              className="secondary"
              disabled={!lista.next}
              onClick={() => setPagina(pagina + 1)}
            >
              Siguiente
            </button>
          </div>
        )}
      </section>
      <section className="publicaciones__detalle" aria-label="Idea de marketing">
        {idea ? (
          <EditorIdea key={idea.id} idea={idea} abrir={abrir} />
        ) : (
          <p className="publicaciones__estado-encargo">
            <PetlyIcon name="file" /> Genera una idea o selecciona un borrador para editarlo y
            programarlo.
          </p>
        )}
      </section>
    </div>
  );
}
