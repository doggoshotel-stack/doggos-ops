// Timeline: kennels down the side, nights across the top, stays as bars.
// Bars start mid-way through the arrival day and end mid-way through the
// departure day, like Mews. Drag a bar onto another kennel to move it; click an
// empty slot to start a booking there.
import { useMemo, useState } from 'react';
import {
  C, STATUS, Page, Button, ErrorBox, useReservations, localIso, addDays, daysBetween,
  parseIso, ownerName, errorText, paidCents,
} from './ui.jsx';
import { pmsApi } from './api.js';

const DW = 46;        // px per night
const RH = 30;        // px per row
const LABEL_W = 96;
const RANGES = [14, 21, 31];

function packLanes(items) {
  // Greedy interval packing for the "Sin asignar" rows.
  const lanes = [];
  const sorted = [...items].sort((a, b) => a.res.check_in.localeCompare(b.res.check_in));
  for (const it of sorted) {
    const lane = lanes.find((l) => l[l.length - 1].res.check_out <= it.res.check_in);
    if (lane) lane.push(it); else lanes.push([it]);
  }
  return lanes;
}

export default function TimelinePage({ meta, version, onOpen, onNew, onChanged, onLogout, onUnauthorized }) {
  const today = localIso();
  const [start, setStart] = useState(() => addDays(today, -2));
  const [days, setDays] = useState(21);
  const end = addDays(start, days);
  const { loading, error, rows, blocks, reload } = useReservations(onUnauthorized, { from: start, to: end }, version);
  const [msg, setMsg] = useState(null);
  const [dragOver, setDragOver] = useState(null);

  const kennels = meta?.kennels || [];
  const totalRooms = meta?.config?.total_rooms || 42;
  const dates = useMemo(() => Array.from({ length: days }, (_, i) => addDays(start, i)), [start, days]);

  const { byKennel, unassignedLanes } = useMemo(() => {
    const map = new Map();
    const loose = [];
    for (const res of rows) {
      if (res.status === 'cancelled') continue;
      const rooms = res.rooms?.length ? res.rooms : [{ id: null, room_index: 1, kennel_id: null }];
      for (const room of rooms) {
        const dogs = (res.dogs || []).filter((d) => !room.id || d.reservation_room_id === room.id);
        const item = { res, room, dogs };
        if (room.kennel_id) {
          if (!map.has(room.kennel_id)) map.set(room.kennel_id, []);
          map.get(room.kennel_id).push(item);
        } else loose.push(item);
      }
    }
    return { byKennel: map, unassignedLanes: packLanes(loose) };
  }, [rows]);

  const freeByDay = useMemo(() => dates.map((d) => {
    let used = 0;
    for (const r of rows) {
      if (r.status !== 'cancelled' && r.check_in <= d && d < r.check_out) used += r.rooms_consumed || 1;
    }
    for (const b of blocks) if (b.start_date <= d && d < b.end_date) used += b.rooms || 1;
    return totalRooms - used;
  }), [dates, rows, blocks, totalRooms]);

  const assign = async (roomId, kennelId) => {
    setMsg(null);
    try {
      await pmsApi.act('kennel', { room_id: roomId, kennel_id: kennelId });
      onChanged();
    } catch (e) {
      if (e.status === 401) return onUnauthorized();
      setMsg(errorText(e.message));
    }
  };

  const unassignedCount = unassignedLanes.reduce((n, l) => n + l.length, 0);
  const gridW = days * DW;

  const sections = [
    { key: 'loose', title: `Sin asignar · ${unassignedCount}`, rows: (unassignedLanes.length ? unassignedLanes : [[]]).map((lane, i) => ({ key: `u${i}`, label: i === 0 ? '—' : '', kennelId: null, items: lane })) },
    ...['Norte', 'Sur'].map((wing) => ({
      key: wing,
      title: wing === 'Norte' ? 'Norte · 1–21' : 'Sur · A–U',
      rows: kennels.filter((k) => k.wing === wing).map((k) => ({ key: k.id, label: k.code, kennelId: k.id, items: byKennel.get(k.id) || [] })),
    })),
  ];

  const headerCell = { position: 'sticky', top: 0, zIndex: 3, background: C.cream };

  return (
    <Page
      wide
      title="Timeline"
      subtitle={`${fmtRange(start, end)} · arrastra una reserva a otra habitación para moverla`}
      onLogout={onLogout}
      onRefresh={reload}
      loading={loading}
      actions={<Button onClick={() => onNew({ check_in: today, check_out: addDays(today, 1) })}>Nueva reserva</Button>}
    >
      {error && <ErrorBox msg={error} />}
      {msg && <ErrorBox>{msg}</ErrorBox>}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <Button small variant="ghost" onClick={() => setStart(addDays(start, -7))} title="Semana anterior">← 7 días</Button>
        <Button small variant="ghost" onClick={() => setStart(addDays(today, -2))}>Hoy</Button>
        <Button small variant="ghost" onClick={() => setStart(addDays(start, 7))} title="Semana siguiente">7 días →</Button>
        <input
          type="date"
          value={start}
          onChange={(e) => e.target.value && setStart(e.target.value)}
          aria-label="Primer día"
          style={{ padding: '5px 10px', borderRadius: 999, border: `1.5px solid ${C.ink}`, background: 'transparent', fontFamily: 'inherit', fontSize: 12, color: C.ink }}
        />
        <span style={{ flex: 1 }} />
        {RANGES.map((n) => (
          <Button key={n} small variant={n === days ? 'solid' : 'ghost'} onClick={() => setDays(n)}>{n} días</Button>
        ))}
      </div>

      <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 250px)', border: `1.5px solid ${C.ink}`, borderRadius: 12, background: '#fff6' }}>
        <div style={{ width: LABEL_W + gridW, position: 'relative' }}>
          {/* date header */}
          <div style={{ display: 'flex', ...headerCell, borderBottom: `1.5px solid ${C.ink}` }}>
            <div style={{ width: LABEL_W, flex: 'none', position: 'sticky', left: 0, background: C.cream, zIndex: 4, padding: '6px 10px', fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              Libres
            </div>
            {dates.map((d, i) => {
              const dt = parseIso(d);
              const wk = dt.getDay() === 0 || dt.getDay() === 6;
              const free = freeByDay[i];
              return (
                <div key={d} style={{ width: DW, flex: 'none', textAlign: 'center', padding: '4px 0', fontSize: 11, lineHeight: 1.25, background: d === today ? C.amarillo : wk ? C.ink08 : 'transparent', borderLeft: `1px solid ${C.ink15}` }}>
                  <div style={{ opacity: 0.7 }}>{dt.toLocaleDateString('es-ES', { weekday: 'short' }).slice(0, 2)}</div>
                  <div style={{ fontWeight: 700 }}>{dt.getDate()}</div>
                  <div style={{ fontWeight: 700, color: free <= 0 ? C.brick : free <= 5 ? '#8a6d00' : C.ink, opacity: free > 5 ? 0.6 : 1 }} title={`${free} habitaciones libres`}>{free}</div>
                </div>
              );
            })}
          </div>

          {sections.map((sec) => (
            <div key={sec.key}>
              <div style={{ position: 'sticky', left: 0, width: LABEL_W + gridW, padding: '6px 10px', fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', background: C.ink08, borderBottom: `1px solid ${C.ink15}` }}>
                {sec.title}
              </div>
              {sec.rows.map((row) => (
                <div
                  key={row.key}
                  style={{ display: 'flex', height: RH, borderBottom: `1px solid ${C.ink15}`, background: dragOver === row.key ? '#78D9D855' : 'transparent' }}
                  onDragOver={(e) => { e.preventDefault(); if (dragOver !== row.key) setDragOver(row.key); }}
                  onDragLeave={() => setDragOver((k) => (k === row.key ? null : k))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(null);
                    const roomId = e.dataTransfer.getData('text/plain');
                    if (roomId) assign(roomId, row.kennelId);
                  }}
                >
                  <div style={{ width: LABEL_W, flex: 'none', position: 'sticky', left: 0, zIndex: 2, background: C.cream, padding: '0 10px', display: 'flex', alignItems: 'center', fontWeight: 700, fontSize: 13, borderRight: `1px solid ${C.ink15}` }}>
                    {row.label}
                  </div>
                  <div
                    style={{ position: 'relative', width: gridW, flex: 'none', cursor: row.kennelId ? 'copy' : 'default' }}
                    onClick={(e) => {
                      if (!row.kennelId || e.target !== e.currentTarget) return;
                      const idx = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / DW);
                      const d = addDays(start, idx);
                      onNew({ check_in: d, check_out: addDays(d, 1), kennel_id: row.kennelId });
                    }}
                  >
                    {dates.map((d, i) => (
                      <div key={d} style={{ position: 'absolute', left: i * DW, top: 0, bottom: 0, width: DW, borderLeft: `1px solid ${C.ink08}`, background: d === today ? '#F5F53D33' : 'transparent', pointerEvents: 'none' }} />
                    ))}
                    {row.items.map((it) => (
                      <Bar key={`${it.res.id}-${it.room.id}`} item={it} start={start} days={days} onOpen={onOpen} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}

function Bar({ item, start, days, onOpen }) {
  const { res, room, dogs } = item;
  const left = Math.max(0, (daysBetween(start, res.check_in) + 0.5) * DW);
  const right = Math.min(days * DW, (daysBetween(start, res.check_out) + 0.5) * DW);
  if (right <= 0 || left >= days * DW || right <= left) return null;
  const s = STATUS[res.status] || STATUS.pending;
  const dogsLabel = dogs.map((d) => d.dog?.name).filter(Boolean).join(', ');
  const label = `${res.owner?.last_name || ownerName(res)}${dogsLabel ? ` · ${dogsLabel}` : ''}`;
  const owes = res.status !== 'cancelled' && paidCents(res) < res.total_cents;
  return (
    <button
      type="button"
      draggable={!!room.id}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', room.id); e.dataTransfer.effectAllowed = 'move'; }}
      onClick={() => onOpen(res.id)}
      title={`${ownerName(res)} · ${dogsLabel || 'sin perros'}\n${res.check_in} → ${res.check_out} · ${s.label}${owes ? ' · pendiente de cobro' : ''}`}
      style={{
        position: 'absolute', left: left + 1, width: right - left - 2, top: 3, height: RH - 6,
        background: s.bg, color: s.fg, border: `1.5px solid ${C.ink}`, borderRadius: 6,
        padding: '0 6px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, textAlign: 'left',
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer',
        boxShadow: owes ? `inset 4px 0 0 ${C.brick}` : 'none',
      }}
    >
      {label}
    </button>
  );
}

function fmtRange(a, b) {
  const f = (iso) => parseIso(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  return `${f(a)} → ${f(addDays(b, -1))}`;
}
