// Side panel for one reservation: view, change status, assign kennels, edit
// with live repricing, cancel — and the same form to create a new booking.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  C, StatusPill, Button, ErrorBox, Field, inputStyle, eur, fmtDay, nights, daysBetween,
  paidCents, ownerName, errorText, eurosToCents, parseIso, addDays,
} from './ui.jsx';
import { pmsApi } from './api.js';

export default function ReservationDrawer({ state, meta, onClose, onChanged, onUnauthorized }) {
  const panelRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    panelRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', justifyContent: 'flex-end' }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: '#21392C55' }} />
      <aside
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={state.mode === 'create' ? 'Nueva reserva' : 'Reserva'}
        style={{ position: 'relative', width: 'min(600px, 100vw)', height: '100%', overflowY: 'auto', background: C.cream, color: C.ink, borderLeft: `1.5px solid ${C.ink}`, padding: '24px 28px 48px', outline: 'none' }}
      >
        {state.mode === 'create'
          ? <CreateFlow prefill={state.prefill} meta={meta} onClose={onClose} onChanged={onChanged} onUnauthorized={onUnauthorized} />
          : <ViewFlow id={state.id} meta={meta} onClose={onClose} onChanged={onChanged} onUnauthorized={onUnauthorized} />}
      </aside>
    </div>
  );
}

function useAction(onUnauthorized) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const run = async (fn) => {
    setBusy(true);
    setErr(null);
    try {
      return await fn();
    } catch (e) {
      if (e.status === 401) onUnauthorized();
      else setErr(errorText(e.message));
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, setErr, run };
}

function Header({ eyebrow, title, onClose, children }) {
  return (
    <header style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 20 }}>
      <div style={{ minWidth: 0 }}>
        <span className="eyebrow" style={{ fontSize: 11, letterSpacing: '0.2em', fontWeight: 700, opacity: 0.7 }}>{eyebrow}</span>
        <h2 className="display" style={{ fontSize: 34, lineHeight: 1.05, overflowWrap: 'anywhere' }}>{title}</h2>
        {children}
      </div>
      <button type="button" onClick={onClose} aria-label="Cerrar" style={{ flex: 'none', width: 36, height: 36, borderRadius: 999, border: `1.5px solid ${C.ink}`, background: 'transparent', fontSize: 18, cursor: 'pointer', color: C.ink }}>×</button>
    </header>
  );
}

function Section({ title, children, right }) {
  return (
    <section style={{ marginTop: 22 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: `1.5px solid ${C.ink}`, paddingBottom: 4, marginBottom: 10 }}>
        <h3 style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 700 }}>{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

const Row = ({ k, v, strong }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '3px 0', fontSize: 14, fontWeight: strong ? 700 : 400 }}>
    <span style={{ opacity: strong ? 1 : 0.8 }}>{k}</span>
    <span style={{ fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{v}</span>
  </div>
);

/* ============================== view ============================== */

function ViewFlow({ id, meta, onClose, onChanged, onUnauthorized }) {
  const [r, setR] = useState(null);
  const [loadErr, setLoadErr] = useState(null);
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const { busy, err, run } = useAction(onUnauthorized);

  useEffect(() => {
    let alive = true;
    setR(null);
    pmsApi.reservation(id)
      .then((d) => alive && setR(d.reservation))
      .catch((e) => { if (e.status === 401) onUnauthorized(); else if (alive) setLoadErr(errorText(e.message)); });
    return () => { alive = false; };
  }, [id, onUnauthorized]);

  const act = async (action, body) => {
    const d = await run(() => pmsApi.act(action, { id, ...body }));
    if (d?.reservation) { setR(d.reservation); onChanged(); }
    return d;
  };

  const assignKennel = async (roomId, kennelId) => {
    const ok = await run(() => pmsApi.act('kennel', { room_id: roomId, kennel_id: kennelId || null }));
    if (ok) {
      const d = await pmsApi.reservation(id);
      setR(d.reservation);
      onChanged();
    }
  };

  if (loadErr) return <><Header eyebrow="Reserva" title="—" onClose={onClose} /><ErrorBox>{loadErr}</ErrorBox></>;
  if (!r) return <><Header eyebrow="Reserva" title="Cargando…" onClose={onClose} /></>;

  if (editing) {
    return (
      <>
        <Header eyebrow="Modificar reserva" title={ownerName(r)} onClose={onClose} />
        <ReservationForm
          meta={meta}
          reservation={r}
          owner={r.owner}
          onUnauthorized={onUnauthorized}
          onCancel={() => setEditing(false)}
          onSaved={(updated) => { setR(updated); setEditing(false); onChanged(); }}
        />
      </>
    );
  }

  const paid = paidCents(r);
  const due = r.total_cents - paid;
  const n = nights(r);
  const editable = !['cancelled', 'checked_out'].includes(r.status);
  const usedKennels = new Set((r.rooms || []).map((x) => x.kennel?.id).filter(Boolean));

  return (
    <>
      <Header eyebrow={`Reserva · ${r.id.slice(0, 8)}`} title={ownerName(r)} onClose={onClose}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
          <StatusPill status={r.status} />
          <span style={{ fontSize: 14 }}>{fmtDay(r.check_in)} → {fmtDay(r.check_out)} · {n} {n === 1 ? 'noche' : 'noches'}</span>
        </div>
      </Header>

      {err && <ErrorBox>{err}</ErrorBox>}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {r.status === 'pending' && <Button disabled={busy} onClick={() => act('status', { status: 'confirmed' })}>Confirmar</Button>}
        {['pending', 'confirmed'].includes(r.status) && <Button disabled={busy} onClick={() => act('status', { status: 'checked_in' })}>Check-in</Button>}
        {r.status === 'checked_in' && <Button disabled={busy} onClick={() => act('status', { status: 'checked_out' })}>Check-out</Button>}
        {editable && <Button variant="ghost" disabled={busy} onClick={() => setEditing(true)}>Modificar</Button>}
        {r.status === 'checked_in' && <Button variant="ghost" small disabled={busy} onClick={() => act('status', { status: 'confirmed' })}>Deshacer check-in</Button>}
        {r.status === 'checked_out' && <Button variant="ghost" small disabled={busy} onClick={() => act('status', { status: 'checked_in' })}>Deshacer check-out</Button>}
        {['pending', 'confirmed'].includes(r.status) && !cancelling && <Button variant="ghost" danger disabled={busy} onClick={() => setCancelling(true)}>Cancelar reserva</Button>}
      </div>

      {cancelling && (
        <div style={{ marginTop: 14, padding: 14, border: `1.5px solid ${C.brick}`, borderRadius: 12 }}>
          <p style={{ fontSize: 14, marginBottom: 10 }}>
            La reserva quedará cancelada y sus habitaciones libres. {paid > 0 && <strong>Hay {eur(paid)} cobrados: la devolución se hace aparte (Facturación).</strong>}
          </p>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (opcional)" style={inputStyle({ width: '100%', marginBottom: 10 })} />
          <div style={{ display: 'flex', gap: 8 }}>
            <Button danger disabled={busy} onClick={async () => { if (await act('cancel', { reason })) setCancelling(false); }}>Sí, cancelar</Button>
            <Button variant="ghost" onClick={() => setCancelling(false)}>No</Button>
          </div>
        </div>
      )}

      <Section title="Cliente">
        <Row k="Email" v={r.owner?.email || '—'} />
        <Row k="Teléfono" v={r.owner?.phone || '—'} />
        {r.owner?.authorized_pickup && <Row k="Recoge" v={r.owner.authorized_pickup} />}
      </Section>

      <Section title={`Habitaciones · ${r.rooms_consumed}`}>
        {(r.rooms || []).map((room) => {
          const roomDogs = (r.dogs || []).filter((d) => d.reservation_room_id === room.id).map((d) => d.dog?.name).join(', ');
          return (
            <div key={room.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0' }}>
              <span style={{ flex: 1, fontSize: 14 }}>{roomDogs || `Habitación ${room.room_index}`}</span>
              <select
                aria-label={`Habitación para ${roomDogs || room.room_index}`}
                value={room.kennel?.id || ''}
                disabled={busy || r.status === 'cancelled'}
                onChange={(e) => assignKennel(room.id, e.target.value)}
                style={inputStyle({ padding: '6px 10px', width: 170 })}
              >
                <option value="">Sin asignar</option>
                {['Norte', 'Sur'].map((wing) => (
                  <optgroup key={wing} label={wing}>
                    {(meta?.kennels || []).filter((k) => k.wing === wing).map((k) => (
                      <option key={k.id} value={k.id} disabled={usedKennels.has(k.id) && room.kennel?.id !== k.id}>{wing} {k.code}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          );
        })}
      </Section>

      <Section title={`Perros · ${r.dogs?.length || 0}`}>
        {(r.dogs || []).map((d) => (
          <div key={d.id} style={{ padding: '6px 0', borderBottom: `1px solid ${C.ink15}` }}>
            <div style={{ fontWeight: 700 }}>{d.dog?.name} <span style={{ fontWeight: 400, opacity: 0.7 }}>{[d.dog?.breed, d.dog?.size].filter(Boolean).join(' · ')}</span></div>
            <div style={{ fontSize: 13, display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
              {d.dog?.approval_status !== 'approved' && <Tag color={C.amarillo}>Sin aprobar</Tag>}
              {d.dog?.allergies && <Tag color="#A23A2A33">Alergias: {d.dog.allergies}</Tag>}
              {d.dog?.med_name && <Tag color={C.lila}>Medicación: {d.dog.med_name}{d.dog.med_dose ? ` (${d.dog.med_dose})` : ''}</Tag>}
              {(d.dog?.food_brand || d.dog?.daily_grams) && <Tag color={C.ink08}>Comida: {[d.dog.food_brand, d.dog.daily_grams && `${d.dog.daily_grams} g/día`].filter(Boolean).join(' · ')}</Tag>}
            </div>
          </div>
        ))}
      </Section>

      <Section title="Precio" right={<span style={{ fontSize: 12, opacity: 0.7 }}>{r.rate_plan?.name} · IVA incluido</span>}>
        {(r.dogs || []).map((d) => <Row key={d.id} k={`${d.dog?.name} · ${d.nights} ${d.nights === 1 ? "noche" : "noches"}`} v={eur(d.price_cents)} />)}
        {(r.services || []).map((s) => <Row key={s.id} k={s.service?.name} v={eur(s.price_cents)} />)}
        {r.discount_cents > 0 && <Row k={`Descuento${r.discount_reason ? ` · ${r.discount_reason}` : ''}`} v={`−${eur(r.discount_cents)}`} />}
        <div style={{ borderTop: `1px solid ${C.ink15}`, marginTop: 6, paddingTop: 6 }}>
          <Row k="Total" v={eur(r.total_cents)} strong />
          <Row k="Pagado" v={eur(paid)} />
          {r.status !== 'cancelled' && <Row k={due >= 0 ? 'Pendiente' : 'A devolver'} v={eur(Math.abs(due))} strong />}
        </div>
      </Section>

      {(r.payments || []).length > 0 && (
        <Section title="Pagos">
          {r.payments.map((p) => (
            <Row key={p.id} k={`${p.type === 'refund' ? 'Devolución' : 'Cobro'} · ${new Date(p.created_at).toLocaleDateString('es-ES')} · ${p.status || '—'}`} v={`${p.type === 'refund' ? '−' : ''}${eur(p.amount_cents)}`} />
          ))}
        </Section>
      )}

      <Section title="Notas">
        <Row k="Petición del cliente" v={r.special_requests || '—'} />
        <Row k="Nota interna" v={r.internal_notes || '—'} />
        {r.cancel_reason && <Row k="Motivo de cancelación" v={r.cancel_reason} />}
      </Section>

      <Section title="Historial">
        <Row k="Creada" v={`${new Date(r.created_at).toLocaleString('es-ES')} · ${r.source === 'staff' ? 'equipo' : r.source === 'mews' ? 'Mews' : 'web'}`} />
        {r.updated_at && <Row k="Última modificación" v={new Date(r.updated_at).toLocaleString('es-ES')} />}
        {r.cancelled_at && <Row k="Cancelada" v={new Date(r.cancelled_at).toLocaleString('es-ES')} />}
        {r.cancellation_deadline && <Row k="Cancelación gratis hasta" v={new Date(r.cancellation_deadline).toLocaleString('es-ES')} />}
      </Section>
    </>
  );
}

function Tag({ children, color }) {
  return <span style={{ padding: '2px 8px', borderRadius: 999, background: color, fontSize: 12 }}>{children}</span>;
}

/* ============================== create ============================== */

function CreateFlow({ prefill, meta, onClose, onChanged, onUnauthorized }) {
  const [owner, setOwner] = useState(null);
  const [createdId, setCreatedId] = useState(null);

  if (createdId) return <ViewFlow id={createdId} meta={meta} onClose={onClose} onChanged={onChanged} onUnauthorized={onUnauthorized} />;

  return (
    <>
      <Header eyebrow="Nueva reserva" title={owner ? ownerName(owner) : 'Elige el cliente'} onClose={onClose} />
      {!owner
        ? <OwnerPicker onPick={setOwner} onUnauthorized={onUnauthorized} />
        : (
          <ReservationForm
            meta={meta}
            owner={owner}
            prefill={prefill}
            onUnauthorized={onUnauthorized}
            onCancel={() => setOwner(null)}
            cancelLabel="Cambiar cliente"
            onSaved={async (res) => {
              if (prefill?.kennel_id && res.rooms?.[0]) {
                // Clicked on a kennel row: try to put the first room there. If it
                // is taken the booking still exists, just unassigned.
                try { await pmsApi.act('kennel', { room_id: res.rooms[0].id, kennel_id: prefill.kennel_id }); } catch { /* left unassigned */ }
              }
              onChanged();
              setCreatedId(res.id);
            }}
          />
        )}
    </>
  );
}

function OwnerPicker({ onPick, onUnauthorized }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ first_name: '', last_name: '', email: '', phone: '', dog_name: '', dog_breed: '' });
  const { busy, err, run } = useAction(onUnauthorized);

  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return undefined; }
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const d = await pmsApi.owners(q);
        if (alive) setResults(d.owners);
      } catch (e) { if (e.status === 401) onUnauthorized(); }
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q, onUnauthorized]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  if (creating) {
    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const d = await run(() => pmsApi.createOwner({
            first_name: form.first_name, last_name: form.last_name, email: form.email, phone: form.phone,
            dogs: form.dog_name ? [{ name: form.dog_name, breed: form.dog_breed }] : [],
          }));
          if (d?.owner) onPick(d.owner);
        }}
        style={{ display: 'grid', gap: 12 }}
      >
        {err && <ErrorBox>{err}</ErrorBox>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Nombre"><input required value={form.first_name} onChange={set('first_name')} style={inputStyle()} /></Field>
          <Field label="Apellidos"><input value={form.last_name} onChange={set('last_name')} style={inputStyle()} /></Field>
        </div>
        <Field label="Email"><input required type="email" value={form.email} onChange={set('email')} style={inputStyle()} /></Field>
        <Field label="Teléfono"><input value={form.phone} onChange={set('phone')} style={inputStyle()} /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Perro"><input value={form.dog_name} onChange={set('dog_name')} placeholder="Nombre" style={inputStyle()} /></Field>
          <Field label="Raza"><input value={form.dog_breed} onChange={set('dog_breed')} style={inputStyle()} /></Field>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Crear cliente'}</Button>
          <Button variant="ghost" onClick={() => setCreating(false)}>Volver a buscar</Button>
        </div>
      </form>
    );
  }

  return (
    <div>
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Busca por nombre, email o teléfono"
        aria-label="Buscar cliente"
        style={inputStyle({ width: '100%' })}
      />
      <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
        {results?.length === 0 && <div style={{ opacity: 0.7, fontSize: 14 }}>Ningún cliente coincide.</div>}
        {(results || []).map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => onPick(o)}
            style={{ textAlign: 'left', padding: '10px 14px', borderRadius: 12, border: `1.5px solid ${C.ink}`, background: 'transparent', fontFamily: 'inherit', color: C.ink, cursor: 'pointer' }}
          >
            <div style={{ fontWeight: 700 }}>{ownerName(o)}</div>
            <div style={{ fontSize: 13, opacity: 0.75 }}>{o.email}{o.phone ? ` · ${o.phone}` : ''}</div>
            <div style={{ fontSize: 13 }}>{(o.dogs || []).map((d) => d.name).join(', ') || 'Sin perros'}</div>
          </button>
        ))}
      </div>
      <div style={{ marginTop: 16 }}>
        <Button variant="ghost" onClick={() => setCreating(true)}>+ Cliente nuevo</Button>
      </div>
    </div>
  );
}

/* ============================== form ============================== */

function ReservationForm({ meta, reservation: r, owner, prefill, onSaved, onCancel, cancelLabel = 'Descartar cambios', onUnauthorized }) {
  const plans = meta?.rate_plans || [];
  const services = meta?.services || [];
  const editing = !!r;

  const [dogs, setDogs] = useState(() => owner?.dogs || (r?.dogs || []).map((d) => d.dog));
  const [f, setF] = useState(() => ({
    check_in: r?.check_in || prefill?.check_in || '',
    check_out: r?.check_out || prefill?.check_out || '',
    rate_plan_id: r?.rate_plan_id || plans[0]?.id || '',
    dog_ids: r ? (r.dogs || []).map((d) => d.dog?.id).filter(Boolean) : (owner?.dogs?.length === 1 ? [owner.dogs[0].id] : []),
    share: r ? r.rooms_consumed < (r.dogs?.length || 0) : true,
    service_ids: r ? (r.services || []).map((s) => s.service?.id).filter(Boolean) : [],
    special_requests: r?.special_requests || '',
    internal_notes: r?.internal_notes || '',
    discount: r?.discount_cents ? String(r.discount_cents / 100).replace('.', ',') : '',
    discount_reason: r?.discount_reason || '',
    confirm: true,
  }));
  const [quote, setQuote] = useState(null);
  const [quoteErr, setQuoteErr] = useState(null);
  const [newDog, setNewDog] = useState(null);
  const { busy, err, run } = useAction(onUnauthorized);

  // When editing, load all of the owner's dogs so staff can add one to the stay.
  useEffect(() => {
    if (!editing || !owner?.email) return undefined;
    let alive = true;
    pmsApi.owners(owner.email).then((d) => {
      const match = (d.owners || []).find((o) => o.id === owner.id);
      if (alive && match?.dogs?.length) setDogs(match.dogs);
    }).catch(() => {});
    return () => { alive = false; };
  }, [editing, owner?.email, owner?.id]);

  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const toggle = (k, id) => setF((s) => ({ ...s, [k]: s[k].includes(id) ? s[k].filter((x) => x !== id) : [...s[k], id] }));

  const validRange = f.check_in && f.check_out && f.check_out > f.check_in;
  const quoteKey = JSON.stringify([f.check_in, f.check_out, f.rate_plan_id, f.share, f.dog_ids.length, [...f.service_ids].sort()]);

  useEffect(() => {
    if (!validRange || !f.rate_plan_id || !f.dog_ids.length) { setQuote(null); setQuoteErr(null); return undefined; }
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const d = await pmsApi.act('quote', {
          check_in: f.check_in, check_out: f.check_out, rate_plan_id: f.rate_plan_id, share: f.share,
          dog_count: f.dog_ids.length, service_ids: f.service_ids, exclude_id: r?.id,
        });
        if (alive) { setQuote(d.quote); setQuoteErr(null); }
      } catch (e) {
        if (e.status === 401) onUnauthorized();
        else if (alive) { setQuote(null); setQuoteErr(errorText(e.message)); }
      }
    }, 250);
    return () => { alive = false; clearTimeout(t); };
    // quoteKey captures every input the price depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey]);

  const rawDiscount = f.discount ? eurosToCents(f.discount) : 0;
  const discountOk = Number.isFinite(rawDiscount) && rawDiscount >= 0;
  const discountCents = editing && discountOk ? rawDiscount : 0;
  const quotedTotal = quote ? quote.subtotal_cents + quote.services_cents - discountCents : null;

  const sundayWarning = useMemo(() => {
    const isSunday = (iso) => iso && parseIso(iso).getDay() === 0;
    const picked = services.filter((s) => f.service_ids.includes(s.id) && s.no_sundays);
    return picked.length && (isSunday(f.check_in) || isSunday(f.check_out));
  }, [services, f.service_ids, f.check_in, f.check_out]);

  const submit = async (e) => {
    e.preventDefault();
    if (editing && !discountOk) return;
    const base = {
      check_in: f.check_in, check_out: f.check_out, rate_plan_id: f.rate_plan_id, share: f.share,
      dog_ids: f.dog_ids, service_ids: f.service_ids,
      special_requests: f.special_requests, internal_notes: f.internal_notes,
    };
    const d = editing
      ? await run(() => pmsApi.act('update', { id: r.id, ...base, discount_cents: discountCents || 0, discount_reason: f.discount_reason }))
      : await run(() => pmsApi.act('create', { owner_id: owner.id, ...base, confirm: f.confirm }));
    if (d?.reservation) onSaved(d.reservation);
  };

  const addDog = async () => {
    const d = await run(() => pmsApi.createDog({ owner_id: owner.id, name: newDog.name, breed: newDog.breed }));
    if (d?.dog) {
      setDogs((xs) => [...xs, d.dog]);
      setF((s) => ({ ...s, dog_ids: [...s.dog_ids, d.dog.id] }));
      setNewDog(null);
    }
  };

  const n = validRange ? daysBetween(f.check_in, f.check_out) : 0;

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 16 }}>
      {err && <ErrorBox>{err}</ErrorBox>}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Entrada">
          <input type="date" required value={f.check_in} onChange={(e) => {
            const v = e.target.value;
            setF((s) => ({ ...s, check_in: v, check_out: s.check_out && s.check_out > v ? s.check_out : (v ? addDays(v, 1) : '') }));
          }} style={inputStyle()} />
        </Field>
        <Field label="Salida" hint={n ? `${n} ${n === 1 ? 'noche' : 'noches'}` : null}>
          <input type="date" required min={f.check_in ? addDays(f.check_in, 1) : undefined} value={f.check_out} onChange={(e) => set('check_out', e.target.value)} style={inputStyle()} />
        </Field>
      </div>

      {plans.length > 1 && (
        <Field label="Tarifa">
          <select value={f.rate_plan_id} onChange={(e) => set('rate_plan_id', e.target.value)} style={inputStyle()}>
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name} · {eur(p.weekday_price_cents)} / {eur(p.weekend_price_cents)}</option>)}
          </select>
        </Field>
      )}

      <Field label="Perros">
        <div style={{ display: 'grid', gap: 6 }}>
          {dogs.map((d) => (
            <label key={d.id} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, fontWeight: 400, letterSpacing: 0 }}>
              <input type="checkbox" checked={f.dog_ids.includes(d.id)} onChange={() => toggle('dog_ids', d.id)} />
              <span><strong>{d.name}</strong> {d.breed && <span style={{ opacity: 0.7 }}>· {d.breed}</span>} {d.approval_status && d.approval_status !== 'approved' && <span style={{ fontSize: 12, background: C.amarillo, padding: '1px 6px', borderRadius: 999 }}>sin aprobar</span>}</span>
            </label>
          ))}
          {!dogs.length && <span style={{ fontWeight: 400, letterSpacing: 0, opacity: 0.7 }}>Este cliente no tiene perros todavía.</span>}
          {newDog ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input autoFocus value={newDog.name} onChange={(e) => setNewDog({ ...newDog, name: e.target.value })} placeholder="Nombre" style={inputStyle({ flex: '1 1 120px', padding: '6px 10px' })} />
              <input value={newDog.breed} onChange={(e) => setNewDog({ ...newDog, breed: e.target.value })} placeholder="Raza" style={inputStyle({ flex: '1 1 120px', padding: '6px 10px' })} />
              <Button small disabled={busy || !newDog.name.trim()} onClick={addDog}>Añadir</Button>
              <Button small variant="ghost" onClick={() => setNewDog(null)}>×</Button>
            </div>
          ) : (
            <span><Button small variant="ghost" onClick={() => setNewDog({ name: '', breed: '' })}>+ Perro nuevo</Button></span>
          )}
        </div>
      </Field>

      {f.dog_ids.length > 1 && (
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
          <input type="checkbox" checked={f.share} onChange={(e) => set('share', e.target.checked)} />
          Comparten habitación (hasta {meta?.config?.max_dogs_per_room || 4} por habitación)
        </label>
      )}

      <Field label="Extras">
        <div style={{ display: 'grid', gap: 6 }}>
          {services.map((s) => (
            <label key={s.id} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, fontWeight: 400, letterSpacing: 0 }}>
              <input type="checkbox" checked={f.service_ids.includes(s.id)} onChange={() => toggle('service_ids', s.id)} />
              <span style={{ flex: 1 }}>{s.name}</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{eur(s.price_cents)}{s.billing === 'per_night' ? ' / noche' : ''}</span>
            </label>
          ))}
          {sundayWarning ? <span style={{ fontWeight: 600, letterSpacing: 0, color: C.brick }}>Ojo: no hacemos transporte los domingos.</span> : null}
        </div>
      </Field>

      {editing && (
        <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 12 }}>
          <Field label="Descuento €" hint={discountOk ? null : 'Escribe un importe, p. ej. 10 o 12,50'}><input inputMode="decimal" value={f.discount} onChange={(e) => set('discount', e.target.value)} placeholder="0" style={inputStyle()} /></Field>
          <Field label="Motivo"><input value={f.discount_reason} onChange={(e) => set('discount_reason', e.target.value)} placeholder="Cliente habitual, compensación…" style={inputStyle()} /></Field>
        </div>
      )}

      <Field label="Petición del cliente"><textarea rows={2} value={f.special_requests} onChange={(e) => set('special_requests', e.target.value)} style={inputStyle({ resize: 'vertical' })} /></Field>
      <Field label="Nota interna"><textarea rows={2} value={f.internal_notes} onChange={(e) => set('internal_notes', e.target.value)} style={inputStyle({ resize: 'vertical' })} /></Field>

      <QuoteBox quote={quote} err={quoteErr} editing={editing} previous={r?.total_cents} total={quotedTotal} discountCents={discountCents} />

      {!editing && (
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
          <input type="checkbox" checked={f.confirm} onChange={(e) => set('confirm', e.target.checked)} />
          Marcar como confirmada (si no, queda pendiente de pago)
        </label>
      )}

      <div style={{ display: 'flex', gap: 8, position: 'sticky', bottom: -48, background: C.cream, padding: '12px 0' }}>
        <Button type="submit" disabled={busy || !quote?.available || !f.dog_ids.length || (editing && !discountOk)}>
          {busy ? 'Guardando…' : editing ? 'Guardar y recalcular' : 'Crear reserva'}
        </Button>
        <Button variant="ghost" onClick={onCancel}>{cancelLabel}</Button>
      </div>
    </form>
  );
}

function QuoteBox({ quote, err, editing, previous, total, discountCents }) {
  if (err) return <ErrorBox>{err}</ErrorBox>;
  if (!quote) return <div style={{ padding: 14, border: `1.5px dashed ${C.ink15}`, borderRadius: 12, fontSize: 14, opacity: 0.75 }}>Elige fechas y perros para ver el precio.</div>;
  const diff = editing ? total - previous : 0;
  return (
    <div style={{ padding: 14, border: `1.5px solid ${C.ink}`, borderRadius: 12, background: quote.available ? '#fff8' : '#A23A2A14' }}>
      <Row k={`${quote.dog_count} ${quote.dog_count === 1 ? 'perro' : 'perros'} × ${quote.nights} ${quote.nights === 1 ? "noche" : "noches"}${quote.weekend_nights ? ` (${quote.weekend_nights} de fin de semana)` : ""}`} v={eur(quote.subtotal_cents)} />
      {quote.services.map((s) => <Row key={s.service_id} k={s.name} v={eur(s.price_cents)} />)}
      {discountCents > 0 && <Row k="Descuento" v={`−${eur(discountCents)}`} />}
      <Row k="Total" v={eur(total)} strong />
      {editing && diff !== 0 && <Row k={`Antes ${eur(previous)}`} v={`${diff > 0 ? '+' : '−'}${eur(Math.abs(diff))}`} />}
      <div style={{ marginTop: 6, fontSize: 13, fontWeight: 600, color: quote.available ? C.ink : C.brick }}>
        {quote.available
          ? `${quote.rooms} ${quote.rooms === 1 ? 'habitación' : 'habitaciones'} · quedan ${quote.free_rooms} libres en la noche más llena`
          : `No hay sitio: hacen falta ${quote.rooms} y la noche más llena tiene ${Math.max(0, quote.free_rooms)} libres.`}
      </div>
    </div>
  );
}
