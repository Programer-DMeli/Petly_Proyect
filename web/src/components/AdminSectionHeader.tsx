import type { ReactNode } from 'react';
import PetlyIcon, { type PetlyIconName } from './PetlyIcon';
import './admin-section-header.css';

type Props = {
  label: string;
  title: string;
  description: string;
  icon: PetlyIconName;
  actions?: ReactNode;
};

export default function AdminSectionHeader({ label, title, description, icon, actions }: Props) {
  return (
    <header className="admin-section-header">
      <img src="/images/admin-inicio-adopciones.png" width="2172" height="724" alt="" />
      <div className="admin-section-header__copy">
        <p className="eyebrow">{label}</p>
        <h1><span className="admin-section-header__icon"><PetlyIcon name={icon} /></span>{title}</h1>
        <p className="muted">{description}</p>
        {actions && <div className="admin-section-header__actions">{actions}</div>}
      </div>
    </header>
  );
}
