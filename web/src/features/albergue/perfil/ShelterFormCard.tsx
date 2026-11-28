import { useId, type ReactNode } from 'react';
import PetlyIcon, { type PetlyIconName } from '../../../components/PetlyIcon';

export default function ShelterFormCard({
  title,
  icon,
  children,
  heading: Heading = 'h4',
}: {
  title: string;
  icon: PetlyIconName;
  children: ReactNode;
  heading?: 'h3' | 'h4' | 'h5';
}) {
  const id = useId();
  return (
    <section className="shelter-form-card" aria-labelledby={id}>
      <Heading id={id} className="shelter-form-card__title">
        <PetlyIcon name={icon} /> {title}
      </Heading>
      {children}
    </section>
  );
}
