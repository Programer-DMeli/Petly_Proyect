import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties, type MouseEvent } from 'react';
import { Link, Outlet, useBlocker, useLocation, useNavigate } from 'react-router-dom';
import PetlyIcon from '../../../../components/PetlyIcon';
import { guidePath, isStepComplete, steps, type Step, type StepStatus } from './guiaAdopcion';
import { useGuideProgress } from './useGuideProgress';
import './guia-adopcion.css';

const statusLabels: Record<StepStatus, string> = {
  pending: 'Pendiente',
  review: 'En revisión',
  attention: 'Por revisar',
  saved: 'Datos guardados',
  complete: 'Completado',
};

function Mascot({ jumping = false }: { jumping?: boolean }) {
  return <span aria-hidden="true" className={`adoption-guide__mascot${jumping ? ' is-jumping' : ''}`}>
    <span className="adoption-guide__sprite" />
  </span>;
}

export default function GuiaAdopcionPage() {
  const { statuses, updateStep, celebration, dismissCelebration, loading, loadError, load } = useGuideProgress();
  const location = useLocation();
  const navigate = useNavigate();
  const active = steps.find(step => location.pathname.replace(/\/$/, '') === `${guidePath}/${step.id}`);
  const heading = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const motion = useRef<Animation | null>(null);
  const returnFocus = useRef<Step | null>(null);
  const drafts = useRef(new Set<string>());
  const markDirty = useCallback((id: string, dirty: boolean) => {
    if (dirty) drafts.current.add(id);
    else drafts.current.delete(id);
  }, []);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    drafts.current.size > 0 && currentLocation.pathname !== nextLocation.pathname);
  const openedCount = steps.filter(step => isStepComplete(statuses[step.id])).length;
  const next = steps.find(step => {
    const status = statuses[step.id];
    return status === 'pending' || status === 'attention' || status === 'saved';
  });
  const completed = steps.find(step => step.id === celebration?.step);
  const mascotStep = completed?.id ?? next?.id
    ?? steps.find(step => statuses[step.id] === 'review')?.id ?? steps[0].id;

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm('Tienes cambios sin guardar. ¿Quieres salir de esta estación?')) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  useEffect(() => {
    if (!active) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      if (!drafts.current.size) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [active]);

  useLayoutEffect(() => {
    return () => {
      motion.current?.cancel();
      motion.current = null;
    };
  }, [location.key]);

  useLayoutEffect(() => {
    if (active) {
      returnFocus.current = active.id;
      heading.current?.scrollIntoView({ block: 'start' });
      heading.current?.querySelector('button')?.focus({ preventScroll: true });
    } else if (returnFocus.current) {
      map.current?.closest('.adoption-guide')?.scrollIntoView({ block: 'start' });
      const target = map.current?.querySelector<HTMLAnchorElement>(`[data-step="${returnFocus.current}"]`);
      target?.focus({ preventScroll: true });
      returnFocus.current = null;
    }
  }, [active]);

  useEffect(() => {
    if (!celebration) return;
    if (active?.id === celebration.step && !drafts.current.size) {
      if ((location.state as { fromGuide?: boolean } | null)?.fromGuide) void navigate(-1);
      else void navigate(guidePath, { replace: true });
      return;
    }
    const timeout = window.setTimeout(dismissCelebration, active ? 800 : 4000);
    return () => window.clearTimeout(timeout);
  }, [active, celebration, dismissCelebration, location.state, navigate]);

  function enter(event: MouseEvent<HTMLAnchorElement>, step: Step) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    motion.current?.cancel();
    const dog = map.current?.querySelector('.adoption-guide__mascot');
    const source = dog?.closest('.adoption-guide__stone');
    const target = map.current?.querySelector(`[data-step="${step}"] .adoption-guide__stone`);
    if (!dog || !source || !target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dismissCelebration();
      return;
    }
    event.preventDefault();
    const from = source.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const x = to.left + to.width / 2 - (from.left + from.width / 2);
    const y = to.top + to.height / 2 - (from.top + from.height / 2);
    const animation = dog.animate([
      { transform: 'translate(0, 0)' },
      { transform: `translate(${x / 2}px, ${y / 2 - 14}px)` },
      { transform: `translate(${x}px, ${y}px)` },
    ], { duration: 240, easing: 'ease-in-out', fill: 'forwards' });
    motion.current = animation;
    animation.onfinish = () => {
      dismissCelebration();
      void navigate(`${guidePath}/${step}`, { state: { fromGuide: true } });
    };
  }

  if (active) {
    const status = statuses[active.id];
    const position = steps.indexOf(active) + 1;
    return <div className="adoption-guide adoption-guide--task">
      <div className="adoption-guide__toolbar" ref={heading} role="group"
        aria-label={`Estación ${position} de ${steps.length}: ${active.label}`}>
        <button type="button" className="secondary adoption-guide__back" onClick={() => {
          if ((location.state as { fromGuide?: boolean } | null)?.fromGuide) void navigate(-1);
          else void navigate(guidePath, { replace: true });
        }}><PetlyIcon name="left" /> Volver a la guía</button>
        <span className="adoption-guide__panel-badge" data-status={status} aria-live="polite">
          {status === 'review' && <PetlyIcon name="clock" />}
          {status ? statusLabels[status] : 'Por consultar'}{('optional' in active) && ' · Opcional'}
        </span>
        <span className="adoption-guide__count">
          {openedCount} de {steps.length}<span className="adoption-guide__sr-only"> pasos completados</span>
        </span>
      </div>
      <div className="adoption-guide__compact-progress">
        <div className="adoption-guide__segments" role="group" aria-label="Progreso por estación">
          {steps.map(step => <span key={step.id} data-status={statuses[step.id]}
            aria-current={step.id === active.id ? 'step' : undefined}>
            {isStepComplete(statuses[step.id]) && <PetlyIcon name="check" />}
            <span className="adoption-guide__sr-only">{step.label}, {statuses[step.id] ? statusLabels[statuses[step.id]!] : 'Por consultar'}</span>
          </span>)}
        </div>
      </div>
      {!loading && loadError && <button type="button" className="secondary adoption-guide__retry" onClick={() => void load()}>
        Reintentar cargar el progreso
      </button>}
      <div className="adoption-guide__task-content" key={active.id}>
        <Outlet context={{ statuses, updateStep, markDirty }} />
      </div>
    </div>;
  }

  return <>
    <section className="adoption-guide adoption-guide--overview" aria-labelledby="adoption-guide-title">
      <header className="adoption-guide__profile-header">
        <span className="adoption-guide__profile-icon"><PetlyIcon name="user" /></span>
        <div>
          <h1 id="adoption-guide-title">Mi perfil</h1>
          <p>Completa tu perfil y prepárate para adoptar.</p>
        </div>
      </header>
      <div className="adoption-guide__feedback" role="status">
        {completed && <>
          <span className="adoption-guide__feedback-icon"><PetlyIcon name="check" /></span>
          <strong>Guardado exitoso</strong>
          <p>{openedCount === steps.length
          ? '¡Completaste la guía!' : `Completaste «${completed.label}».`}</p>
          <button type="button" className="adoption-guide__dismiss secondary" aria-label="Cerrar confirmación"
            onClick={dismissCelebration}>×</button>
        </>}
      </div>
      <div className="adoption-guide__map-frame">
        <div className="adoption-guide__map" ref={map}>
          <div className="adoption-guide__summary">
            <h2>Guía de adopción</h2>
            <div className="adoption-guide__progress" role="progressbar" aria-label="Progreso de la guía"
              aria-valuenow={openedCount} aria-valuemin={0} aria-valuemax={steps.length}>
              <span key={celebration?.id} data-celebrating={!!celebration}
                style={{
                  width: `${openedCount / steps.length * 100}%`,
                  '--guide-previous-fill': openedCount ? (openedCount - 1) / openedCount : 0,
                } as CSSProperties} />
            </div>
            <p role="status">{loading ? 'Cargando tu progreso…' : `${openedCount} de ${steps.length} pasos completados`}</p>
            {!loading && (loadError || statuses['verificacion-identidad'] === 'review') && (
              <button type="button" className="secondary" onClick={() => void load()}>
                {loadError ? 'Reintentar cargar el progreso' : 'Actualizar progreso'}
              </button>
            )}
          </div>
          <div className="adoption-guide__preview" aria-hidden="true">
            {steps.map(step => <span className="adoption-guide__marker" key={step.id}
              data-status={statuses[step.id]} data-highlighted={next?.id === step.id} />)}
          </div>
          <ol className="adoption-guide__stations" aria-label="Pasos de la guía">
            {steps.map((step, index) => {
              const status = statuses[step.id];
              const highlighted = next?.id === step.id;
              return <li key={step.id} className="adoption-guide__station" data-status={status} data-highlighted={highlighted} data-celebrating={completed?.id === step.id}>
                <Link
                  data-step={step.id} to={`${guidePath}/${step.id}`}
                  state={{ fromGuide: true }}
                  onClick={event => enter(event, step.id)}
                >
                  <span className="adoption-guide__stone">
                    <PetlyIcon name={isStepComplete(status) ? 'check' : status === 'review' ? 'clock' : step.icon} />
                    {mascotStep === step.id && <Mascot key={celebration?.id} jumping={!!celebration} />}
                  </span>
                  <span className="adoption-guide__step-copy">
                    <strong>{index + 1}. {step.label}</strong>
                    <small>{status ? statusLabels[status] : 'Por consultar'}{('optional' in step) && ' · Opcional'}</small>
                  </span>
                </Link>
              </li>;
            })}
          </ol>
        </div>
        <div className="adoption-guide__map-actions">
          {next && <Link className="button" to={`${guidePath}/${next.id}`} state={{ fromGuide: true }}
            onClick={event => enter(event, next.id)}>Continuar mi perfil <PetlyIcon name="forward" /></Link>}
          {openedCount === steps.length && <Link className="button" to="/adoptante/catalogo">
            Explorar mascotas <PetlyIcon name="forward" />
          </Link>}
        </div>
      </div>
    </section>
    <div className="adoption-guide__secondary-action">
      <Link className="button secondary" to="/adoptante/registro-albergue">
        <PetlyIcon name="home" /> Registrar un albergue
      </Link>
    </div>
  </>;
}
