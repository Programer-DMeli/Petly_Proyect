import { useEffect, useRef, useState } from 'react';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { django, errorMessage, json } from '../../../../services/http';
import { confirmationsPath, type Confirmation, useGuide } from './guiaAdopcion';

export default function ConfirmarPasoGuia({ step, label }: { step: Confirmation; label: string }) {
  const { statuses, updateStep } = useGuide();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const justConfirmed = useRef(false);
  const completion = useRef<HTMLParagraphElement>(null);
  const done = statuses[step] === 'complete';

  useEffect(() => {
    if (done && justConfirmed.current) {
      justConfirmed.current = false;
      completion.current?.focus({ preventScroll: true });
    }
  }, [done]);

  async function confirm() {
    if (saving.current || done) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await django(confirmationsPath, { method: 'PUT', body: json({ paso: step }) });
      justConfirmed.current = true;
      updateStep(step, 'complete');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <div className="adoption-guide__confirmation">
    <Feedback error={error} />
    {done
      ? <p ref={completion} tabIndex={-1} role="status" className="adoption-guide__done"><PetlyIcon name="check" /> Paso completado</p>
      : <button type="button" disabled={busy} onClick={() => void confirm()}>{busy ? 'Guardando…' : label}</button>}
  </div>;
}
