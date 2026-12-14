// PMS menu definition. Kept separate from the PMS pages so the Ops sidebar can
// import it without pulling the whole PMS bundle (which is lazy-loaded).

const icon = (children) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
    {children}
  </svg>
);

export const PMS_HOME = '#/pms';

export const PMS_NAV = [
  { hash: '#/pms',             label: 'Inicio',      icon: icon(<><path d="M3 9.5 L10 3.5 L17 9.5" /><path d="M5 8 L5 16.5 L15 16.5 L15 8" /></>) },
  { hash: '#/pms/timeline',    label: 'Timeline',    icon: icon(<><path d="M2.5 5 L17.5 5 M2.5 10 L17.5 10 M2.5 15 L17.5 15" /><rect x="5" y="3.5" width="6" height="3" fill="currentColor" stroke="none" /><rect x="9" y="8.5" width="7" height="3" fill="currentColor" stroke="none" /></>) },
  { hash: '#/pms/reservas',    label: 'Reservas',    icon: icon(<><rect x="2.5" y="4.5" width="15" height="13" rx="1" /><path d="M2.5 8.5 L17.5 8.5 M6.5 2.5 L6.5 5.5 M13.5 2.5 L13.5 5.5 M6 12 L9 12" /></>) },
  { hash: '#/pms/clientes',    label: 'Clientes',    icon: icon(<><circle cx="10" cy="6.5" r="3" /><path d="M3.5 17.5 C3.5 13.5 6.5 11.5 10 11.5 C13.5 11.5 16.5 13.5 16.5 17.5" /></>) },
  { hash: '#/pms/facturacion', label: 'Facturación', icon: icon(<><path d="M5 2.5 L15 2.5 L15 17.5 L12.5 16 L10 17.5 L7.5 16 L5 17.5 Z" /><path d="M7.5 7 L12.5 7 M7.5 10.5 L12.5 10.5" /></>) },
  { hash: '#/pms/emails',      label: 'Emails',      icon: icon(<><rect x="2.5" y="4.5" width="15" height="11" rx="1" /><path d="M3 5 L10 11 L17 5" /></>) },
  { hash: '#/pms/ajustes',     label: 'Ajustes',     icon: icon(<><circle cx="10" cy="10" r="2.5" /><path d="M10 2.5 V4.5 M10 15.5 V17.5 M2.5 10 H4.5 M15.5 10 H17.5 M4.7 4.7 L6.1 6.1 M13.9 13.9 L15.3 15.3 M4.7 15.3 L6.1 13.9 M13.9 6.1 L15.3 4.7" /></>) },
];

export function isPmsRoute(route) {
  return route === '#/pms' || route.startsWith('#/pms/');
}

export function isPmsNavActive(route, hash) {
  if (hash === '#/pms') return route === '#/pms';
  return route === hash || route.startsWith(`${hash}/`);
}
