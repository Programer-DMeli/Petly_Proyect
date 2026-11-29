export default function GuideMascot({ jumping = false }: { jumping?: boolean }) {
  return <span aria-hidden="true" className={`adoption-guide__mascot${jumping ? ' is-jumping' : ''}`}>
    <span className="adoption-guide__sprite" />
  </span>;
}
