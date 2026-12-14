// Shared look + helpers for the PMS screens.
import { useCallback, useEffect, useRef, useState } from 'react';
import { pmsApi } from './api.js';

export const C = {
  cream: '#EAE8DD',
  ink: '#21392C',
  amarillo: '#F5F53D',
  celeste: '#78D9D8',
  lila: '#AD95E6',
  brick: '#A23A2A',
  ink15: '#21392C26',
  ink08: '#21392C14',
};

export const STATUS = {
  pending:     { label: 'Pendiente de pago', bg: '#F5F53D', fg: C.ink },
  confirmed:   { label: 'Confirmada',        bg: C.celeste, fg: C.ink },
  checked_in:  { label: 'En casa',           bg: C.ink,     fg: C.cream },
  checked_out: { label: 'Salida',            bg: '#D5D3C8', fg: C.ink },
  cancelled:   { label: 'Cancelada',         bg: '#A23A2A22', fg: C.brick },
};

const ERRORS = {
  no_availability: 'No hay habitaciones libres para esas fechas.',
  kennel_taken: 'Esa habitación ya está ocupada en esas fechas.',
  not_editable: 'Esta reserva ya no se puede modificar.',
  not_cancellable: 'Solo se pueden cancelar reservas pendientes o confirmadas.',
  invalid_transition: 'La reserva ha cambiado de estado. Actualiza y vuelve a intentarlo.',
  invalid_range: 'Revisa las fechas: la salida tiene que ser posterior a la entrada.',
  no_dogs: 'Elige al menos un perro.',
  dog_not_owned: 'Ese perro no pertenece a este cliente.',
  invalid_rate_plan: 'Elige una tarifa.',
  discount_too_large: 'El descuento no puede ser mayor que el total.',
  invalid_discount: 'El descuento no es válido.',
  email_exists: 'Ya existe un cliente con ese email. Búscalo en lugar de crearlo.',
  invalid_email: 'El email no es válido.',
  name_required: 'Falta el nombre del cliente.',
  dog_name_required: 'Falta el nombre del perro.',
  not_found: 'No se ha encontrado la reserva.',
  db_error: 'Error de la base de datos.',
};
export const errorText = (code) => ERRORS[code] || `Algo ha fallado (${code}).`;

export const eur = (cents) =>
  (Number(cents || 0) / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

const pad = (n) => String(n).padStart(2, '0');
export function localIso(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function parseIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(iso, n) {
  const d = parseIso(iso);
  d.setDate(d.getDate() + n);
  return localIso(d);
}
export function daysBetween(a, b) {
  return Math.round((parseIso(b) - parseIso(a)) / 864e5);
}
export function fmtDay(iso, opts = { weekday: 'short', day: '2-digit', month: 'short' }) {
  if (!iso) return '—';
  return parseIso(iso).toLocaleDateString('es-ES', opts);
}
export const nights = (r) => daysBetween(r.check_in, r.check_out);

export function paidCents(r) {
  return (r.payments || []).reduce((sum, p) => {
    if (p.status && p.status !== 'paid') return sum;
    return sum + (p.type === 'refund' ? -1 : 1) * (p.amount_cents || 0);
  }, 0);
}
export function ownerName(r) {
  const o = r.owner || r || {};
  return `${o.first_name || ''} ${o.last_name || ''}`.trim() || o.email || 'Sin nombre';
}
export function dogNames(r) {
  return (r.dogs || []).map((d) => d.dog?.name).filter(Boolean).join(', ') || '—';
}
export function eurosToCents(v) {
  const n = Number(String(v || '0').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

/* ----------------------------- data hooks ----------------------------- */

// The Ops shell re-renders every clock tick; keep the loader stable so it runs
// once per real change (range or version), not once per parent render.
export function useReservations(onUnauthorized, range = null, version = 0) {
  const [state, setState] = useState({ loading: true, error: null, rows: [], blocks: [], range: null });
  const unauthRef = useRef(onUnauthorized);
  unauthRef.current = onUnauthorized;
  const from = range?.from;
  const to = range?.to;

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await pmsApi.reservations(from && to ? { from, to } : {});
      setState({
        loading: false, error: null, rows: data.reservations || [], blocks: data.blocks || [],
        range: { from: data.from, to: data.to },
      });
    } catch (e) {
      if (e.status === 401) return unauthRef.current?.();
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  }, [from, to]);

  useEffect(() => { load(); }, [load, version]);
  return { ...state, reload: load };
}

/* ----------------------------- pieces ----------------------------- */

export function StatusPill({ status }) {
  const s = STATUS[status] || { label: status, bg: C.ink08, fg: C.ink };
  return (
    <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, background: s.bg, color: s.fg, whiteSpace: 'nowrap' }}>
      {s.label}
    </span>
  );
}

export function Page({ title, subtitle, children, onLogout, onRefresh, loading, actions, wide }) {
  return (
    <div style={{ padding: '32px 32px 48px', maxWidth: wide ? 'none' : 1400 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 24 }}>
        <div>
          <span className="eyebrow" style={{ fontSize: 11, letterSpacing: '0.2em', fontWeight: 700, opacity: 0.7 }}>PMS</span>
          <h1 className="display" style={{ fontSize: 44, lineHeight: 1 }}>{title}</h1>
          {subtitle && <div style={{ marginTop: 6, opacity: 0.75 }}>{subtitle}</div>}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {actions}
          {onRefresh && <Button onClick={onRefresh} disabled={loading} variant="ghost">{loading ? 'Cargando…' : 'Actualizar'}</Button>}
          {onLogout && <Button onClick={onLogout} variant="ghost">Salir del PMS</Button>}
        </div>
      </header>
      {children}
    </div>
  );
}

export function Tile({ label, value, sub, accent }) {
  return (
    <div style={{ padding: 20, border: `1.5px solid ${C.ink}`, borderRadius: 16, background: accent ? C.amarillo : 'transparent' }}>
      <div style={{ fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase', fontWeight: 700, opacity: 0.75 }}>{label}</div>
      <div className="display" style={{ fontSize: 48, lineHeight: 1.1 }}>{value}</div>
      {sub && <div style={{ fontSize: 13, opacity: 0.7 }}>{sub}</div>}
    </div>
  );
}

export function ErrorBox({ msg, children }) {
  return (
    <div role="alert" style={{ padding: 14, marginBottom: 16, borderRadius: 10, background: '#A23A2A1A', color: C.brick, fontWeight: 600 }}>
      {children || `Error al cargar los datos (${msg}).`}
    </div>
  );
}

export function Button({ children, onClick, disabled, variant = 'solid', type = 'button', small, danger, title }) {
  const solid = variant === 'solid';
  const color = danger ? C.brick : C.ink;
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      style={{
        padding: small ? '6px 12px' : '10px 16px', borderRadius: 999, fontFamily: 'inherit',
        fontSize: small ? 12 : 13, fontWeight: 700, letterSpacing: '0.04em',
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1,
        background: solid ? color : 'transparent', color: solid ? C.cream : color,
        border: `1.5px solid ${color}`, whiteSpace: 'nowrap',
      }}
    >
      {children}
    </button>
  );
}

export function inputStyle(extra = {}) {
  return {
    padding: '10px 14px', borderRadius: 10, border: `1.5px solid ${C.ink}`, background: 'transparent',
    fontFamily: 'inherit', fontSize: 14, color: C.ink, minWidth: 0, ...extra,
  };
}

export function Field({ label, children, hint }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 700, letterSpacing: '0.06em' }}>
      <span style={{ textTransform: 'uppercase', opacity: 0.75 }}>{label}</span>
      {children}
      {hint && <span style={{ fontWeight: 400, letterSpacing: 0, opacity: 0.7 }}>{hint}</span>}
    </label>
  );
}

export function Centered({ children }) {
  return <div style={{ minHeight: '70vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24 }}>{children}</div>;
}
