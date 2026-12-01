import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FavoriteHeart } from '../../../../components/FavoritesProvider';
import PetlyIcon from '../../../../components/PetlyIcon';
import { useFavorites } from '../../../../services/favorites';
import { formatAge } from '../../../../services/formatAge';
import { mediaUrl } from '../../../../services/http';
import type { Pet } from '../../../../services/types';
import './favoritos.css';

type Categoria = 'todas' | 'perros' | 'gatos' | 'otros';
function categoria(pet: Pet): Categoria {
  const especie = pet.especie.toLocaleLowerCase().trim();
  if (['perro', 'perra', 'canino'].includes(especie)) return 'perros';
  if (['gato', 'gata', 'felino'].includes(especie)) return 'gatos';
  return 'otros';
}

export default function FavoritosPage() {
  const { items, loading, refresh } = useFavorites();
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<Categoria>('todas');
  const filtros: { id: Categoria; nombre: string }[] = [
    { id: 'todas', nombre: 'Todas' }, { id: 'perros', nombre: 'Perros' },
    { id: 'gatos', nombre: 'Gatos' }, { id: 'otros', nombre: 'Otros' },
  ];
  const resultados = items.filter(pet => (filtro === 'todas' || categoria(pet) === filtro)
    && [pet.nombre, pet.especie, pet.albergue, pet.temperamento].some(valor => valor?.toLocaleLowerCase().includes(busqueda.trim().toLocaleLowerCase())));

  if (loading) return <section className="favorites-page">
    <header className="workspace-page-heading"><div><span className="workspace-eyebrow">MI ADOPCIÓN</span><h1>Mis favoritos</h1><p>Pequeñas miradas que ya tienen un lugar en tu corazón.</p></div>
      <button className="secondary" disabled={loading} onClick={() => void refresh()}>Actualizar favoritos</button></header>
    <p role="status">Cargando favoritos…</p>
  </section>;

  return <section className="favorites-populated" aria-labelledby="favorites-title">
    <header className="favorites-populated__heading"><span className="favorites-populated__icon"><PetlyIcon name="heart" /></span><div><h1 id="favorites-title">Mis favoritos</h1><p>Pequeñas miradas que ya tienen un lugar en tu corazón.</p></div></header>
    <div className="favorites-populated__summary"><span className="favorites-populated__count"><PetlyIcon name="heart" /> {items.length} {items.length === 1 ? 'mascota favorita' : 'mascotas favoritas'}</span>{items.length > 0 && <Link className="favorites-populated__explore" to="/adoptante/catalogo"><PetlyIcon name="search" /> Explorar más mascotas</Link>}</div>
    <div className="favorites-populated__toolbar"><label className="favorites-populated__search"><PetlyIcon name="search" /><span className="visually-hidden">Buscar en mis favoritos</span><input type="search" placeholder="Buscar en mis favoritos..." value={busqueda} onChange={event => setBusqueda(event.target.value)} /></label>
      <div className="favorites-populated__filters" aria-label="Filtrar favoritos por especie">{filtros.map(opcion => <button type="button" key={opcion.id} aria-pressed={filtro === opcion.id} onClick={() => setFiltro(opcion.id)}>{opcion.id !== 'todas' && <PetlyIcon name="paw" />}{opcion.nombre} ({opcion.id === 'todas' ? items.length : items.filter(pet => categoria(pet) === opcion.id).length})</button>)}</div></div>
    {!items.length ? <div className="favorites-empty"><img src="/images/favoritos-vacio.png" alt="" /><h2>Aún no tienes mascotas favoritas</h2><p>Explora el catálogo, conoce sus historias y agrega<br /> a tus peludos favoritos con el ♡.</p><Link className="button favorites-empty__link" to="/adoptante/catalogo"><PetlyIcon name="paw" /> Explorar mascotas</Link></div> : resultados.length ? <div className="favorites-populated__grid">{resultados.map(pet => <article className="favorite-pet" key={pet.id}>
      <div className="favorite-pet__media">{pet.fotografiaUrl ? <img src={mediaUrl(pet.fotografiaUrl)} alt={pet.nombre} loading="lazy" /> : <div className="favorite-pet__placeholder"><PetlyIcon name="paw" /> Fotografía por añadir</div>}<FavoriteHeart pet={pet} /><span className="favorite-pet__state"><PetlyIcon name="paw" /> {pet.estado}</span></div>
      <div className="favorite-pet__body"><div className="favorite-pet__name"><h2>{pet.nombre}</h2><span><PetlyIcon name="paw" /> {pet.especie}</span></div><p><PetlyIcon name="calendar" /> {pet.tamano} · {formatAge(pet.edadMeses)}</p><p><PetlyIcon name="home" /> <strong>{pet.albergue}</strong></p>{pet.temperamento && <p><PetlyIcon name="heart" /> {pet.temperamento}</p>}<Link className="favorite-pet__detail" to={`/adoptante/catalogo?search=${encodeURIComponent(pet.nombre)}`} aria-label={`Buscar ${pet.nombre} en el catálogo`}>Buscar en catálogo <span aria-hidden="true">↗</span></Link></div>
    </article>)}</div> : <p role="status">No encontramos mascotas para esta búsqueda.</p>}
  </section>;
}
