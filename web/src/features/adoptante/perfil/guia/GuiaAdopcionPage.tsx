import { useLayoutEffect, useRef } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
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
  const path = location.pathname.replace(/\/$/, '');
  const active = steps.find(step => path === `${guidePath}/${step.id}`);
  const activeId = active?.id;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const celebrationTitle = useRef<HTMLHeadingElement>(null);
  const restoreFormFocus = useRef(false);
  const stations = useRef<Partial<Record<Step, HTMLAnchorElement | null>>>({});
  const previousPanel = useRef<Step | undefined>(undefined);
  const entry = location.state as { fromGuide?: boolean } | null;
  const enteredFromGuide = entry?.fromGuide === true;
  const openedCount = steps.filter(step => isStepComplete(statuses[step.id])).length;
  const next = steps.find(step => statuses[step.id] === 'pending')
    ?? steps.find(step => statuses[step.id] === 'attention');
  const completed = steps.find(step => step.id === celebration?.step && (!activeId || step.id === activeId));
  const followup = completed && steps[steps.indexOf(completed) + 1];
  const activeFollowup = active && isStepComplete(statuses[active.id]) && steps[steps.indexOf(active) + 1];
  const recommended = completed ? followup : next;
  const allComplete = openedCount === steps.length;
  const panelKey = activeId ?? completed?.id;
  const mascotStep = (completed && (followup?.id ?? completed.id)) ?? activeId ?? next?.id
    ?? steps.find(step => statuses[step.id] === 'review')?.id ?? steps[0].id;

  function close() {
    dismissCelebration();
    if (!active) return;
    if (enteredFromGuide) void navigate(-1);
    else void navigate(guidePath, { replace: true });
  }

  function dismissPanel() {
    if (!completed) return close();
    restoreFormFocus.current = !!active;
    dismissCelebration();
  }

  useLayoutEffect(dismissCelebration, [location.key, dismissCelebration]);

  useLayoutEffect(() => {
    if (!panelKey) {
      if (previousPanel.current) stations.current[previousPanel.current]?.focus();
      previousPanel.current = undefined;
      return;
    }
    previousPanel.current = panelKey;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const compact = window.matchMedia('(max-width: 760px)');
    const syncDialog = () => {
      if (dialog.open) dialog.close();
      if (compact.matches) dialog.showModal();
      else dialog.show();
      (celebrationTitle.current ?? closeRef.current)?.focus({ preventScroll: true });
    };
    syncDialog();
    compact.addEventListener('change', syncDialog);
    return () => {
      compact.removeEventListener('change', syncDialog);
      if (dialog.open) dialog.close();
    };
  }, [panelKey]);

  useLayoutEffect(() => {
    if (completed) celebrationTitle.current?.focus();
    else if (restoreFormFocus.current) {
      restoreFormFocus.current = false;
      closeRef.current?.focus();
    }
  }, [completed]);

  return <section className="adoption-guide" aria-labelledby="adoption-guide-title">
    {active || completed ? (
      <dialog
        ref={dialogRef}
        className={`adoption-guide__panel adoption-guide__panel--${panelKey}`}
        aria-label={completed ? undefined : active?.label}
        aria-labelledby={completed ? 'guide-celebration-title' : undefined}
        onCancel={event => {
          event.preventDefault();
          if (!dialogRef.current?.querySelector('[role="dialog"][aria-modal="true"]')) dismissPanel();
        }}
        onKeyDown={event => {
          // Non-modal panels have no native Escape action. A nested confirmation handles its own dismissal.
          if (event.key === 'Escape' && !event.currentTarget.matches(':modal')
            && !event.currentTarget.querySelector('[role="dialog"][aria-modal="true"]')) {
            event.preventDefault();
            dismissPanel();
          }
        }}
      >
        {active && <>
          <div className="adoption-guide__panel-bar" hidden={!!completed}>
            <button ref={closeRef} type="button" className="adoption-guide__back secondary" onClick={close}>
              <PetlyIcon name="left" /> Volver a la guía
            </button>
            <span className="adoption-guide__panel-badge" data-status={statuses[active.id]} aria-live="polite">
              {statusLabels[statuses[active.id] ?? 'pending']}
            </span>
          </div>
          <div className="adoption-guide__panel-content" key={active.id} hidden={!!completed}>
            <span className="adoption-guide__panel-companion"><Mascot /></span>
            <span className="adoption-guide__panel-icon" aria-hidden="true"><PetlyIcon name={active.icon} /></span>
            <Outlet context={{ statuses, updateStep }} />
            {activeFollowup && <div className="adoption-guide__step-actions">
              <Link className="button" to={`${guidePath}/${activeFollowup.id}`}
                replace state={{ fromGuide: enteredFromGuide }}>
                Continuar a {activeFollowup.label} <PetlyIcon name="forward" />
              </Link>
            </div>}
          </div>
        </>}
        {completed && <div className="adoption-guide__panel-content adoption-guide__celebration-scroll">
          <section className="adoption-guide__celebration" key={celebration?.id}>
            <div className="adoption-guide__celebration-art" aria-hidden="true">
              <PetlyIcon name="sparkle" /><Mascot jumping /><PetlyIcon name="heart" />
            </div>
            <div className="adoption-guide__celebration-copy">
              <span className="adoption-guide__celebration-stamp"><PetlyIcon name="check" /> {openedCount} de {steps.length} pasos</span>
              <h2 id="guide-celebration-title" ref={celebrationTitle} tabIndex={-1}>
                {allComplete ? '¡Completaste la guía!' : '¡Felicidades, completaste este paso!'}
              </h2>
              {statuses[completed.id] === 'saved'
                ? <p>Guardaste tus datos del DNI. Puedes continuar y volver a esta estación para comprobarlos.</p>
                : <p>Terminaste el paso <strong>«{completed.label}»</strong>.</p>}
              {followup && <div className="adoption-guide__celebration-next">
                <span className="adoption-guide__celebration-icon"><PetlyIcon name={followup.icon} /></span>
                <div>
                  <span>Siguiente estación</span>
                  <strong>{followup.label}</strong>
                </div>
              </div>}
              <div className="adoption-guide__celebration-actions">
                {followup && <Link className="button" to={`${guidePath}/${followup.id}`}
                  replace={!!active} state={{ fromGuide: !active || enteredFromGuide }}
                  onClick={dismissCelebration}>
                  Ir al siguiente paso <PetlyIcon name="forward" />
                </Link>}
                {allComplete && !followup && <Link className="button" to="/adoptante/catalogo">
                  Explorar mascotas <PetlyIcon name="forward" />
                </Link>}
                <button type="button" className="secondary" onClick={close}>Volver al mapa</button>
              </div>
            </div>
          </section>
        </div>}
      </dialog>
    ) : (
      <div className="adoption-guide__welcome">
        <div className="adoption-guide__welcome-copy">
          <p>Mi perfil</p>
          <h2>Un hogar empieza<br />con un primer paso.</h2>
          <p>Prepara tu perfil para darle la bienvenida a tu próximo compañero.</p>
          {next && <Link className="button" to={`${guidePath}/${next.id}`} state={{ fromGuide: true }}>
            Continuar con {next.label.toLocaleLowerCase('es-PE')} <PetlyIcon name="forward" />
          </Link>}
          {openedCount === steps.length && <Link className="button" to="/adoptante/catalogo">
            Explorar mascotas <PetlyIcon name="forward" />
          </Link>}
          <Link className="button secondary" to="/adoptante/registro-albergue">
            <PetlyIcon name="home" /> Registrar un albergue
          </Link>
        </div>
        <span className="adoption-guide__welcome-art" aria-hidden="true">
          <PetlyIcon name="heart" /><Mascot /><PetlyIcon name="paw" />
        </span>
      </div>
    )}

    <div className="adoption-guide__map">
      <div className="adoption-guide__summary">
        <h1 id="adoption-guide-title">Guía de adopción</h1>
        <progress value={openedCount} max={steps.length} aria-label="Progreso de la guía" />
        <p role="status">{loading ? 'Cargando tu progreso…' : `${openedCount} de ${steps.length} pasos completados`}</p>
        {!loading && (loadError || statuses['verificacion-identidad'] === 'review') && (
          <button type="button" className="secondary" onClick={() => void load()}>
            {loadError ? 'Reintentar cargar el progreso' : 'Actualizar progreso'}
          </button>
        )}
      </div>
      <div className="adoption-guide__preview" aria-hidden="true">
        {steps.map(step => <span className="adoption-guide__marker" key={step.id}
          data-status={statuses[step.id]} data-highlighted={recommended?.id === step.id} />)}
      </div>
      <ol className="adoption-guide__stations" aria-label="Pasos de la guía">
        {steps.map((step, index) => {
          const status = statuses[step.id];
          const highlighted = (!completed && activeId === step.id) || recommended?.id === step.id;
          return <li key={step.id} className="adoption-guide__station" data-status={status} data-highlighted={highlighted}>
            <Link
              ref={node => { stations.current[step.id] = node; }}
              to={`${guidePath}/${step.id}`}
              state={{ fromGuide: !activeId || enteredFromGuide }}
              replace={!!activeId}
              onClick={dismissCelebration}
              aria-current={activeId === step.id ? 'step' : undefined}
            >
              <span className="adoption-guide__stone">
                <PetlyIcon name={isStepComplete(status) ? 'check' : step.icon} />
                {mascotStep === step.id && <Mascot />}
              </span>
              <span className="adoption-guide__step-copy">
                <strong>{index + 1}. {step.label}</strong>
                <small>{status ? statusLabels[status] : 'Por consultar'}</small>
              </span>
            </Link>
          </li>;
        })}
      </ol>
    </div>
  </section>;
}
