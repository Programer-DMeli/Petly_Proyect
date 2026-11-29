import { Outlet } from 'react-router-dom';
export default function AdminLayout() {
  return (
    <div className="workspace workspace--admin">
      <div id="herramientas-admin">
        <Outlet />
      </div>
    </div>
  );
}
