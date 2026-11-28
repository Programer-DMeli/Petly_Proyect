import MensajesFlotante from '../components/MensajesFlotante';
import AsistenteChat from '../components/AsistenteChat';
import { Outlet, useLocation } from 'react-router-dom';
import { isShelterHome } from '../features/albergue/perfil/shelterHomeRoute';

export default function AlbergueLayout() {
  const { pathname, search } = useLocation();
  const home = isShelterHome(pathname, search);
  return (
    <div className="workspace workspace--albergue">
      <Outlet />
      {!home && (
        <div className="shelter-workspace__support">
          <MensajesFlotante espacio="albergue" inline />
          <AsistenteChat inline />
        </div>
      )}
    </div>
  );
}
