const paths = {
  clipboard: 'M9 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3M9 3h6v4H9zm-1 9h.01M8 16h.01m3-4h5m-5 4h5',
  ruler: 'm3 9 6-6 12 12-6 6zM8 8l2 2m1-5-2 2m2 4 2 2m1 1 2 2m1-5-2 2',
  pulse: 'M20 5a5 5 0 0 0-7 0l-1 1-1-1a5 5 0 0 0-7 7l8 8 8-8a5 5 0 0 0 0-7ZM4 11h4l2-3 3 6 2-3h5',
  camera: 'M4 6h4l2-3h4l2 3h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  home: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm4-3.9a4 4 0 0 1 0 7.8',
  trophy: 'M8 21h8m-4-4v4M7 4h10v7a5 5 0 0 1-10 0zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8m-8 4h6',
  building:
    'M3 21V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v16M2 21h20M9 21v-5h6v5M7 7h.01M12 7h.01M17 7h.01M7 11h.01M12 11h.01M17 11h.01',
  sparkle: 'M10 2 8 8 2 10l6 2 2 6 2-6 6-2-6-2-2-6ZM19 13l-1 3-3 1 3 1 1 3 1-3 3-1-3-1-1-3Z',
  paw: 'M8 14c1.5-2 2.5-2.5 4-2.5s2.5.5 4 2.5l2 3c1 2-.3 4-2.4 4-1.4 0-2.4-1-3.6-1s-2.2 1-3.6 1C6.3 21 5 19 6 17z M3 8.5a1.6 2.2-30 1 0 2.8-1.6A1.6 2.2-30 0 0 3 8.5ZM8 5.5a1.5 2.2-10 1 0 3-.5 1.5 2.2-10 0 0-3 .5ZM13 5a1.5 2.2 10 1 0 3 .5 1.5 2.2 10 0 0-3-.5ZM18.2 6.9A1.6 2.2 30 1 0 21 8.5a1.6 2.2 30 0 0-2.8-1.6Z',
  message: 'M21 11.5a8.4 8.4 0 0 1-8.5 8.5H4l1.8-3.5A8.5 8.5 0 1 1 21 11.5ZM8 12h8m-8 4h4',
  shield: 'M12 22s7-3.6 7-10V5l-7-3-7 3v7c0 6.4 7 10 7 10Zm-3-10 2 2 4-4',
  shieldLock: 'M12 22s8-3.8 8-10.5V5l-8-3-8 3v6.5C4 18.2 12 22 12 22Z|M9 11h6v5H9zM10 11V9a2 2 0 0 1 4 0v2',
  filter: 'M3 4h18v2l-7 7v6l-4 2v-8L3 6z',
  refresh: 'M20 7v5h-5M4 17v-5h5M4.7 8A8 8 0 0 1 18 5l2 2M4 17l2 2a8 8 0 0 0 13.3-3',
  search: 'M15.5 15.5 21 21M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  calendar:
    'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm11-2v4M8 3v4M3 10h18m-12 5h.01m3 0h.01m3 0h.01',
  heart:
    'M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z',
  star: 'm12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z',
  gift: 'M3 8h18v4H3zm2 4v9h14v-9M12 8v13m0-13H8a2.5 2.5 0 1 1 2.4-3.2L12 8Zm0 0h4a2.5 2.5 0 1 0-2.4-3.2L12 8Z',
  check: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-14 0 3 3 5-6',
  book: 'M12 7v14m0-14C9 4 5 4 2 5v14c3-1 7-1 10 2 3-3 7-3 10-2V5c-3-1-7-1-10 2Z',
  forward: 'M4 12h15m-6-6 6 6-6 6',
  left: 'm15 18-6-6 6-6',
  right: 'm9 6 6 6-6 6',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0',
  identity: 'M3 5h18v14H3zM11 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-5 6a3 3 0 0 1 6 0m3-6h3m-3 4h3',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2',
} as const;

export type PetlyIconName = keyof typeof paths;

export default function PetlyIcon({ name }: { name: PetlyIconName }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name].split('|').map(path => <path key={path} d={path} />)}
    </svg>
  );
}
