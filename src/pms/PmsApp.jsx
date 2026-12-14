// PMS (Mews replacement) — Phase 0 shell.
// Lazy-loaded from App.jsx for any #/pms route. Talks only to /api/pms/*.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pmsApi } from './api.js';

const C = {
  cream: '#EAE8DD',
  ink: '#21392C',
  amarillo: '#F5F53D',
  celeste: '#78D9D8',
  lila: '#AD95E6',
  brick: '#A23A2A',
  ink15: '#21392C26',
  ink08: '#21392C14',
};

const STATUS = {
  pending:     { label: 'Pendiente de pago', bg: '#F5F53D', fg: C.ink },
  confirmed:   { label: 'Confirmada',        bg: C.celeste, fg: C.ink },
  checked_in:  { label: 'En casa',           bg: C.ink,     fg: C.cream },
  checked_out: { label: 'Salida',            bg: C.ink08,   fg: C.ink },
  cancelled:   { label: 'Cancelada',         bg: '#A23A2A22', fg: C.brick },
};

const eur = (cents) =>
  (Number(cents || 0) / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

function localIso(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fmtDay(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', { weekday: 'short', day: '2-digit', month: 'short' });
}

function nights(r) {
  const a = new Date(`${r.check_in}T00:00:00`);
  const b = new Date(`${r.check_out}T00:00:00`);
  return Math.round((b - a) / 864e5);
}

function paidCents(r) {
  return (r.payments || []).reduce((sum, p) => {
    if (p.status && p.status !== 'paid') return sum;
    return sum + (p.type === 'refund' ? -1 : 1) * (p.amount_cents || 0);
  }, 0);
}

function ownerName(r) {
  const o = r.owner || {};
  return `${o.first_name || ''} ${o.last_name || ''}`.trim() || o.email || 'Sin nombre';
}

function dogNames(r) {
  return (r.dogs || []).map((d) => d.dog?.name).filter(Boolean).join(', ') || '—';
}

/* ----------------------------- shell ----------------------------- */

export default function PmsApp({ route }) {
  const [auth, setAuth] = useState('checking'); // checking | in | out | error

  const check = useCallback(async () => {
    try {
      await pmsApi.me();
      setAuth('in');
    } catch (e) {
      setAuth(e.status === 401 ? 'out' : 'error');
    }
  }, []);

  useEffect(() => { check(); }, [check]);
  const onUnauthorized = useCallback(() => setAuth('out'), []);
  const logout = useCallback(async () => {
    try { await pmsApi.logout(); } finally { setAuth('out'); }
  }, []);

  if (auth === 'checking') return <Centered>Cargando…</Centered>;
  if (auth === 'error') {
    return (
      <Centered>
        <p style={{ marginBottom: 12 }}>No se puede conectar con el servidor del PMS.</p>
        <Button onClick={check}>Reintentar</Button>
      </Centered>
    );
  }
  if (auth === 'out') return <PmsLogin onSuccess={() => setAuth('in')} />;

  return <PmsRouter route={route} onLogout={logout} onUnauthorized={onUnauthorized} />;
}

function PmsRouter({ route, onLogout, onUnauthorized }) {
  const section = route.replace(/^#\/pms\/?/, '').split('/')[0] || 'inicio';
  const props = { onLogout, onUnauthorized };
  switch (section) {
    case 'reservas':
      return <ReservationsPage {...props} />;
    case 'timeline':
      return <Placeholder {...props} title="Timeline" phase="Fase 1" note="Cuadrícula de habitaciones por día con las reservas como bloques; crear, mover y modificar reservas desde aquí." />;
    case 'clientes':
      return <Placeholder {...props} title="Clientes" phase="Fase 2" note="Ficha de cliente con pestañas: resumen, perfil, pagos, facturación e historial de acciones." />;
    case 'facturacion':
      return <Placeholder {...props} title="Facturación" phase="Fase 3" note="Cuentas por estancia, cobros, enlaces de pago de Stripe, devoluciones, proformas y facturas." />;
    case 'emails':
      return <Placeholder {...props} title="Emails" phase="Fase 4" note="Confirmación, recibo, check-in online, check-out y valoración; con registro de envíos." />;
    case 'ajustes':
      return <Placeholder {...props} title="Ajustes" phase="Fase 5" note="Tarifas, temporadas, extras, habitaciones y cuentas del equipo." />;
    default:
      return <HomePage {...props} />;
  }
}

/* ----------------------------- data hook ----------------------------- */

function useReservations(onUnauthorized) {
  const [state, setState] = useState({ loading: true, error: null, rows: [], range: null });
  // The Ops shell re-renders every clock tick; keep `load` stable so the fetch
  // effect runs once per mount, not once per parent render.
  const unauthRef = useRef(onUnauthorized);
  unauthRef.current = onUnauthorized;

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await pmsApi.reservations();
      setState({ loading: false, error: null, rows: data.reservations || [], range: { from: data.from, to: data.to } });
    } catch (e) {
      if (e.status === 401) return unauthRef.current?.();
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

/* ----------------------------- pages ----------------------------- */

function HomePage({ onLogout, onUnauthorized }) {
  const { loading, error, rows, reload } = useReservations(onUnauthorized);
  const today = localIso();
  const live = rows.filter((r) => r.status !== 'cancelled');
  const arrivals = live.filter((r) => r.check_in === today);
  const departures = live.filter((r) => r.check_out === today);
  const inHouse = live.filter((r) => r.check_in <= today && r.check_out > today);
  const unpaid = live.filter((r) => r.status === 'pending' || paidCents(r) < r.total_cents);
  const dogsInHouse = inHouse.reduce((n, r) => n + (r.dogs?.length || 0), 0);

  return (
    <Page title="Inicio" subtitle="PMS · resumen del día" onLogout={onLogout} onRefresh={reload} loading={loading}>
      {error && <ErrorBox msg={error} />}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <Tile label="Llegadas hoy" value={arrivals.length} sub={`${arrivals.reduce((n, r) => n + (r.dogs?.length || 0), 0)} perros`} />
        <Tile label="Salidas hoy" value={departures.length} />
        <Tile label="En casa" value={inHouse.length} sub={`${dogsInHouse} perros`} />
        <Tile label="Pendiente de cobro" value={unpaid.length} sub="reservas" accent={unpaid.length > 0} />
      </div>

      <h3 className="display" style={{ fontSize: 26, margin: '32px 0 12px' }}>Llegadas de hoy</h3>
      <ReservationTable rows={arrivals} empty="No hay llegadas hoy." />
    </Page>
  );
}

function ReservationsPage({ onLogout, onUnauthorized }) {
  const { loading, error, rows, range, reload } = useReservations(onUnauthorized);
  const [status, setStatus] = useState('active');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (status === 'active' && r.status === 'cancelled') return false;
      if (status !== 'active' && status !== 'all' && r.status !== status) return false;
      if (!needle) return true;
      const hay = `${ownerName(r)} ${r.owner?.email || ''} ${dogNames(r)} ${r.id}`.toLowerCase();
      return hay.includes(needle);
    });
  }, [rows, status, q]);

  const subtitle = range ? `${filtered.length} reservas · ${fmtDay(range.from)} → ${fmtDay(range.to)}` : '';

  return (
    <Page title="Reservas" subtitle={subtitle} onLogout={onLogout} onRefresh={reload} loading={loading}>
      {error && <ErrorBox msg={error} />}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar cliente, email o perro"
          style={inputStyle({ flex: '1 1 260px' })}
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={inputStyle({ flex: '0 0 220px' })}>
          <option value="active">Activas (sin canceladas)</option>
          <option value="all">Todas</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      <ReservationTable rows={filtered} empty={loading ? 'Cargando…' : 'No hay reservas en este rango.'} />
    </Page>
  );
}

/* ----------------------------- pieces ----------------------------- */

function ReservationTable({ rows, empty }) {
  if (!rows.length) {
    return <div style={{ padding: 24, border: `1.5px dashed ${C.ink15}`, borderRadius: 12, opacity: 0.7 }}>{empty}</div>;
  }
  const th = { textAlign: 'left', padding: '10px 12px', fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', fontWeight: 700, borderBottom: `1.5px solid ${C.ink}` };
  const td = { padding: '12px', borderBottom: `1px solid ${C.ink15}`, fontSize: 14, verticalAlign: 'top' };
  return (
    <div style={{ overflowX: 'auto', border: `1.5px solid ${C.ink}`, borderRadius: 12, background: '#fff8' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 820 }}>
        <thead>
          <tr>
            <th style={th}>Cliente</th>
            <th style={th}>Perros</th>
            <th style={th}>Entrada</th>
            <th style={th}>Salida</th>
            <th style={{ ...th, textAlign: 'right' }}>Noches</th>
            <th style={th}>Estado</th>
            <th style={{ ...th, textAlign: 'right' }}>Total</th>
            <th style={{ ...th, textAlign: 'right' }}>Pagado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const paid = paidCents(r);
            const owes = r.status !== 'cancelled' && paid < r.total_cents;
            return (
              <tr key={r.id}>
                <td style={td}>
                  <div style={{ fontWeight: 700 }}>{ownerName(r)}</div>
                  <div style={{ fontSize: 12, opacity: 0.7 }}>{r.owner?.email}</div>
                </td>
                <td style={td}>{dogNames(r)}</td>
                <td style={td}>{fmtDay(r.check_in)}</td>
                <td style={td}>{fmtDay(r.check_out)}</td>
                <td style={{ ...td, textAlign: 'right' }}>{nights(r)}</td>
                <td style={td}><StatusPill status={r.status} /></td>
                <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{eur(r.total_cents)}</td>
                <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: owes ? C.brick : C.ink, fontWeight: owes ? 700 : 400 }}>
                  {eur(paid)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function StatusPill({ status }) {
  const s = STATUS[status] || { label: status, bg: C.ink08, fg: C.ink };
  return (
    <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, background: s.bg, color: s.fg, whiteSpace: 'nowrap' }}>
      {s.label}
    </span>
  );
}

function Page({ title, subtitle, children, onLogout, onRefresh, loading }) {
  return (
    <div style={{ padding: '32px 32px 48px', maxWidth: 1400 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 24 }}>
        <div>
          <span className="eyebrow" style={{ fontSize: 11, letterSpacing: '0.2em', fontWeight: 700, opacity: 0.7 }}>PMS</span>
          <h1 className="display" style={{ fontSize: 44, lineHeight: 1 }}>{title}</h1>
          {subtitle && <div style={{ marginTop: 6, opacity: 0.75 }}>{subtitle}</div>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {onRefresh && <Button onClick={onRefresh} disabled={loading}>{loading ? 'Cargando…' : 'Actualizar'}</Button>}
          <Button onClick={onLogout} variant="ghost">Salir del PMS</Button>
        </div>
      </header>
      {children}
    </div>
  );
}

function Placeholder({ title, phase, note, onLogout }) {
  return (
    <Page title={title} subtitle={`Llega en ${phase}`} onLogout={onLogout}>
      <div style={{ padding: 28, border: `1.5px dashed ${C.ink}`, borderRadius: 16, maxWidth: 720, lineHeight: 1.6 }}>
        {note}
      </div>
    </Page>
  );
}

function Tile({ label, value, sub, accent }) {
  return (
    <div style={{ padding: 20, border: `1.5px solid ${C.ink}`, borderRadius: 16, background: accent ? C.amarillo : 'transparent' }}>
      <div style={{ fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase', fontWeight: 700, opacity: 0.75 }}>{label}</div>
      <div className="display" style={{ fontSize: 48, lineHeight: 1.1 }}>{value}</div>
      {sub && <div style={{ fontSize: 13, opacity: 0.7 }}>{sub}</div>}
    </div>
  );
}

function ErrorBox({ msg }) {
  return (
    <div style={{ padding: 14, marginBottom: 16, borderRadius: 10, background: '#A23A2A1A', color: C.brick, fontWeight: 600 }}>
      Error al cargar los datos ({msg}).
    </div>
  );
}

function Button({ children, onClick, disabled, variant = 'solid', type = 'button' }) {
  const solid = variant === 'solid';
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: '10px 16px', borderRadius: 999, fontFamily: 'inherit', fontSize: 13, fontWeight: 700,
        letterSpacing: '0.05em', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1,
        background: solid ? C.ink : 'transparent', color: solid ? C.cream : C.ink,
        border: `1.5px solid ${C.ink}`,
      }}
    >
      {children}
    </button>
  );
}

function inputStyle(extra = {}) {
  return {
    padding: '10px 14px', borderRadius: 10, border: `1.5px solid ${C.ink}`, background: 'transparent',
    fontFamily: 'inherit', fontSize: 14, color: C.ink, ...extra,
  };
}

function Centered({ children }) {
  return <div style={{ minHeight: '70vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24 }}>{children}</div>;
}

function PmsLogin({ onSuccess }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await pmsApi.login(password);
      onSuccess();
    } catch (err) {
      setError(err.status === 401 ? 'Contraseña incorrecta.' : 'No se pudo iniciar sesión. Inténtalo de nuevo.');
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Centered>
      <form onSubmit={submit} style={{ width: '100%', maxWidth: 400, padding: 32, border: `1.5px solid ${C.ink}`, borderRadius: 20, textAlign: 'center' }}>
        <span className="eyebrow" style={{ fontSize: 11, letterSpacing: '0.2em', fontWeight: 700, opacity: 0.7 }}>PMS</span>
        <h1 className="display" style={{ fontSize: 40, lineHeight: 1.1, marginBottom: 8 }}>Reservas</h1>
        <p style={{ fontSize: 14, opacity: 0.75, marginBottom: 20 }}>Acceso del equipo. Cobros y datos de clientes.</p>
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Contraseña del PMS"
          aria-label="Contraseña del PMS"
          style={inputStyle({ width: '100%', marginBottom: 12 })}
        />
        {error && <div style={{ color: C.brick, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{error}</div>}
        <Button type="submit" disabled={busy || !password}>{busy ? 'Entrando…' : 'Entrar'}</Button>
      </form>
    </Centered>
  );
}
