// PMS (Mews replacement). Lazy-loaded from App.jsx for any #/pms route.
// Talks only to /api/pms/*.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pmsApi } from './api.js';
import {
  C, STATUS, Page, Tile, ErrorBox, Button, Centered, StatusPill, inputStyle,
  useReservations, localIso, fmtDay, nights, paidCents, ownerName, dogNames, eur, addDays,
} from './ui.jsx';

const TimelinePage = lazy(() => import('./Timeline.jsx'));
const ReservationDrawer = lazy(() => import('./ReservationDrawer.jsx'));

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

// Rate plans, extras, kennels and config: loaded once per PMS session.
function useMeta(onUnauthorized) {
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);
  const unauthRef = useRef(onUnauthorized);
  unauthRef.current = onUnauthorized;
  useEffect(() => {
    pmsApi.meta().then(setMeta).catch((e) => {
      if (e.status === 401) unauthRef.current?.();
      else setError(e.message);
    });
  }, []);
  return { meta, error };
}

function PmsRouter({ route, onLogout, onUnauthorized }) {
  const section = route.replace(/^#\/pms\/?/, '').split('/')[0] || 'inicio';
  const { meta, error: metaError } = useMeta(onUnauthorized);
  const [drawer, setDrawer] = useState(null); // { mode:'view', id } | { mode:'create', prefill }
  const [version, setVersion] = useState(0);

  const onOpen = useCallback((id) => setDrawer({ mode: 'view', id }), []);
  const onNew = useCallback((prefill) => setDrawer({ mode: 'create', prefill }), []);
  const onClose = useCallback(() => setDrawer(null), []);
  const onChanged = useCallback(() => setVersion((v) => v + 1), []);

  const props = { onLogout, onUnauthorized, onOpen, onNew, onChanged, version, meta };

  let page;
  switch (section) {
    case 'reservas':
      page = <ReservationsPage {...props} />;
      break;
    case 'timeline':
      page = <TimelinePage {...props} />;
      break;
    case 'clientes':
      page = <Placeholder {...props} title="Clientes" phase="Fase 2" note="Ficha de cliente con pestañas: resumen, perfil, pagos, facturación e historial de acciones." />;
      break;
    case 'facturacion':
      page = <Placeholder {...props} title="Facturación" phase="Fase 3" note="Cuentas por estancia, cobros, enlaces de pago de Stripe, devoluciones, proformas y facturas." />;
      break;
    case 'emails':
      page = <Placeholder {...props} title="Emails" phase="Fase 4" note="Confirmación, recibo, check-in online, check-out y valoración; con registro de envíos." />;
      break;
    case 'ajustes':
      page = <Placeholder {...props} title="Ajustes" phase="Fase 5" note="Tarifas, temporadas, extras, habitaciones y cuentas del equipo." />;
      break;
    default:
      page = <HomePage {...props} />;
  }

  return (
    <>
      {metaError && <div style={{ padding: '16px 32px 0' }}><ErrorBox msg={metaError} /></div>}
      <Suspense fallback={<Centered>Cargando…</Centered>}>{page}</Suspense>
      {drawer && meta && (
        <Suspense fallback={null}>
          <ReservationDrawer state={drawer} meta={meta} onClose={onClose} onChanged={onChanged} onUnauthorized={onUnauthorized} />
        </Suspense>
      )}
    </>
  );
}

/* ----------------------------- pages ----------------------------- */

function HomePage({ onLogout, onUnauthorized, onOpen, onNew, version }) {
  const { loading, error, rows, reload } = useReservations(onUnauthorized, null, version);
  const today = localIso();
  const live = rows.filter((r) => r.status !== 'cancelled');
  const arrivals = live.filter((r) => r.check_in === today);
  const departures = live.filter((r) => r.check_out === today);
  const inHouse = live.filter((r) => r.check_in <= today && r.check_out > today);
  const unpaid = live.filter((r) => r.status === 'pending' || paidCents(r) < r.total_cents);
  const dogsInHouse = inHouse.reduce((n, r) => n + (r.dogs?.length || 0), 0);

  return (
    <Page
      title="Inicio"
      subtitle="PMS · resumen del día"
      onLogout={onLogout}
      onRefresh={reload}
      loading={loading}
      actions={<Button onClick={() => onNew({ check_in: today, check_out: addDays(today, 1) })}>Nueva reserva</Button>}
    >
      {error && <ErrorBox msg={error} />}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <Tile label="Llegadas hoy" value={arrivals.length} sub={`${arrivals.reduce((n, r) => n + (r.dogs?.length || 0), 0)} perros`} />
        <Tile label="Salidas hoy" value={departures.length} />
        <Tile label="En casa" value={inHouse.length} sub={`${dogsInHouse} perros`} />
        <Tile label="Pendiente de cobro" value={unpaid.length} sub="reservas" accent={unpaid.length > 0} />
      </div>

      <h3 className="display" style={{ fontSize: 26, margin: '32px 0 12px' }}>Llegadas de hoy</h3>
      <ReservationTable rows={arrivals} empty="No hay llegadas hoy." onOpen={onOpen} />

      <h3 className="display" style={{ fontSize: 26, margin: '32px 0 12px' }}>Salidas de hoy</h3>
      <ReservationTable rows={departures} empty="No hay salidas hoy." onOpen={onOpen} />
    </Page>
  );
}

function ReservationsPage({ onLogout, onUnauthorized, onOpen, onNew, version }) {
  const [range, setRange] = useState(() => ({ from: addDays(localIso(), -30), to: addDays(localIso(), 90) }));
  const { loading, error, rows, reload } = useReservations(onUnauthorized, range, version);
  const [status, setStatus] = useState('active');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (status === 'active' && r.status === 'cancelled') return false;
      if (status !== 'active' && status !== 'all' && r.status !== status) return false;
      if (!needle) return true;
      const hay = `${ownerName(r)} ${r.owner?.email || ''} ${r.owner?.phone || ''} ${dogNames(r)} ${r.id}`.toLowerCase();
      return hay.includes(needle);
    });
  }, [rows, status, q]);

  return (
    <Page
      title="Reservas"
      subtitle={`${filtered.length} reservas con estancia entre ${fmtDay(range.from)} y ${fmtDay(range.to)}`}
      onLogout={onLogout}
      onRefresh={reload}
      loading={loading}
      actions={<Button onClick={() => onNew({ check_in: localIso(), check_out: addDays(localIso(), 1) })}>Nueva reserva</Button>}
    >
      {error && <ErrorBox msg={error} />}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar cliente, email, teléfono o perro"
          style={inputStyle({ flex: '1 1 260px' })}
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={inputStyle({ flex: '0 0 220px' })}>
          <option value="active">Activas (sin canceladas)</option>
          <option value="all">Todas</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <input type="date" aria-label="Desde" value={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} style={inputStyle({ flex: '0 0 160px' })} />
        <input type="date" aria-label="Hasta" value={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} style={inputStyle({ flex: '0 0 160px' })} />
      </div>
      <ReservationTable rows={filtered} empty={loading ? 'Cargando…' : 'No hay reservas en este rango.'} onOpen={onOpen} />
    </Page>
  );
}

/* ----------------------------- pieces ----------------------------- */

function ReservationTable({ rows, empty, onOpen }) {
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
              <tr
                key={r.id}
                tabIndex={0}
                onClick={() => onOpen?.(r.id)}
                onKeyDown={(e) => { if (e.key === 'Enter') onOpen?.(r.id); }}
                style={{ cursor: onOpen ? 'pointer' : 'default' }}
              >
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

function Placeholder({ title, phase, note, onLogout }) {
  return (
    <Page title={title} subtitle={`Llega en ${phase}`} onLogout={onLogout}>
      <div style={{ padding: 28, border: `1.5px dashed ${C.ink}`, borderRadius: 16, maxWidth: 720, lineHeight: 1.6 }}>
        {note}
      </div>
    </Page>
  );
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
