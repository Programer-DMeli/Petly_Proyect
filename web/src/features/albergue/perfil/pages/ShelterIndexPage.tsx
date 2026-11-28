import { useLocation } from 'react-router-dom';
import { isShelterHome } from '../shelterHomeRoute';
import PanelAlberguePage from './PanelAlberguePage';
import ShelterDashboard from './ShelterDashboard';

export default function ShelterIndexPage() {
  const { pathname, search } = useLocation();
  return isShelterHome(pathname, search) ? <ShelterDashboard /> : <PanelAlberguePage />;
}
