import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { geocodeAll } from './geocode.js';

const C = { cream: '#EAE8DD', ink: '#21392C', amarillo: '#F5F53D', celeste: '#78D9D8', ink08: '#21392C14', ink15: '#21392C26' };

// IGN's grey base map: free, no key, and the same agency as the geocoder.
const TILES = 'https://www.ign.es/wmts/ign-base?service=WMTS&request=GetTile&version=1.0.0&layer=IGNBase-gris&style=default&tilematrixset=GoogleMapsCompatible&format=image/jpeg&TileMatrix={z}&TileCol={x}&TileRow={y}';

const time = (v) => { const t = v ? new Date(v).getTime() : 0; return Number.isNaN(t) ? 0 : t; };

/** One entry per client (by email), using the address on their newest ficha. */
export function clientsFromFichas(fichas) {
  const map = new Map();
  [...(fichas || [])].sort((a, b) => time(b.submittedAt) - time(a.submittedAt)).forEach((h, i) => {
    const key = h.email || (h.guest || '').toLowerCase() || h.id || `anon-${i}`;
    if (!map.has(key)) map.set(key, { key, id: h.id, guest: h.guest, pets: new Set(), address: '' });
    const c = map.get(key);
    if (h.pet) c.pets.add(h.pet.trim());
    if (!c.address && h.address) { c.address = h.address; c.id = h.id || c.id; }
  });
  return [...map.values()].map((c) => ({ ...c, pets: [...c.pets] }));
}

// Popups are built as DOM nodes, never HTML strings: names and addresses are
// typed by the public in the HubSpot form.
function popupFor(items, doubtful) {
  const root = document.createElement('div');
  const line = (text, style) => { const d = document.createElement('div'); d.textContent = text; Object.assign(d.style, style); root.append(d); return d; };
  items.forEach((c, i) => {
    const name = line('', { fontWeight: 700, marginTop: i ? '10px' : 0 });
    const a = document.createElement('a');
    a.textContent = c.guest || 'Sin nombre';
    a.style.color = C.ink;
    if (c.id) a.href = `#/clients/${encodeURIComponent(c.id)}`;
    name.append(a);
    if (c.pets.length) line(c.pets.join(', '), {});
    line(c.address, { opacity: 0.7 });
  });
  if (doubtful) line(`Ubicación dudosa (${items[0].geo.muni}): revisa la dirección en la ficha.`, { marginTop: '8px', fontStyle: 'italic' });
  return root;
}

export default function CustomerMap({ fichas }) {
  const clients = useMemo(() => clientsFromFichas(fichas), [fichas]);
  const withAddress = useMemo(() => clients.filter((c) => c.address), [clients]);
  // The app refetches every minute; only redo work when addresses change.
  const addressKey = useMemo(() => JSON.stringify([...new Set(withAddress.map((c) => c.address))].sort()), [withAddress]);

  const [geo, setGeo] = useState({ results: {}, done: 0, total: 0 });
  const [attempt, setAttempt] = useState(0);
  const [showDoubtful, setShowDoubtful] = useState(true);

  useEffect(() => {
    const ctrl = new AbortController();
    geocodeAll(JSON.parse(addressKey), (results, done, total) => {
      if (!ctrl.signal.aborted) setGeo({ results, done, total });
    }, ctrl.signal);
    return () => ctrl.abort();
  }, [addressKey, attempt]);

  const { sure, doubtful, missing, failed, towns } = useMemo(() => {
    const out = { sure: [], doubtful: [], missing: [], failed: 0 };
    for (const c of withAddress) {
      const g = geo.results[c.address];
      if (!g) continue;
      if (g.status === 'ok') out.sure.push({ ...c, geo: g });
      else if (g.status === 'doubtful') out.doubtful.push({ ...c, geo: g });
      else if (g.status === 'error') out.failed += 1;
      else out.missing.push(c);
    }
    const count = {};
    out.sure.forEach((c) => { count[c.geo.muni] = (count[c.geo.muni] || 0) + 1; });
    out.towns = Object.entries(count).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return out;
  }, [withAddress, geo]);

  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const fittedRef = useRef(false);

  useEffect(() => {
    const map = L.map(boxRef.current, { scrollWheelZoom: false }).setView([41.48, 2.08], 10);
    L.tileLayer(TILES, { maxZoom: 18, attribution: '© Instituto Geográfico Nacional · CartoCiudad' }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(boxRef.current);
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const draw = (list, isDoubtful) => {
      const spots = new Map();
      list.forEach((c) => {
        const k = `${c.geo.lat.toFixed(5)},${c.geo.lng.toFixed(5)}`;
        if (!spots.has(k)) spots.set(k, []);
        spots.get(k).push(c);
      });
      spots.forEach((items) => {
        L.circleMarker([items[0].geo.lat, items[0].geo.lng], {
          radius: 6 + Math.min(6, (items.length - 1) * 2),
          color: isDoubtful ? C.ink : C.cream,
          weight: 1.5,
          dashArray: isDoubtful ? '3 3' : null,
          fillColor: isDoubtful ? C.cream : C.ink,
          fillOpacity: isDoubtful ? 0.7 : 0.85,
        }).bindPopup(() => popupFor(items, isDoubtful)).addTo(layer);
      });
    };
    if (showDoubtful) draw(doubtful, true);
    draw(sure, false);
  }, [sure, doubtful, showDoubtful]);

  // Fit once, when lookups finish, so refreshes don't undo the user's zoom.
  // Outer 3% on each side is ignored so one far-away client can't zoom us out.
  const working = geo.done < geo.total;
  useEffect(() => {
    if (fittedRef.current || working || !sure.length || !mapRef.current) return;
    const mid = (vals) => { const v = [...vals].sort((a, b) => a - b); const cut = Math.floor(v.length * 0.03); return [v[cut], v[v.length - 1 - cut]]; };
    const [s, n] = mid(sure.map((c) => c.geo.lat));
    const [w, e] = mid(sure.map((c) => c.geo.lng));
    mapRef.current.fitBounds([[s, w], [n, e]], { padding: [24, 24], maxZoom: 13 });
    fittedRef.current = true;
  }, [sure, working]);

  const top = towns.slice(0, 12);
  const restCount = towns.slice(12).reduce((a, [, n]) => a + n, 0);
  const max = Math.max(1, ...top.map(([, n]) => n), restCount);
  const noAddress = clients.length - withAddress.length;

  return (
    <section className="tile" style={{ padding: 20, marginBottom: 24 }}>
      <h2 className="display" style={{ fontSize: 22, color: C.ink, margin: 0 }}>Dónde viven nuestros clientes</h2>
      <div className="eyebrow eyebrow-sm" style={{ opacity: 0.55, marginTop: 2, marginBottom: 14 }} aria-live="polite">
        {!clients.length ? 'Sin fichas HubSpot'
          : working ? `Localizando direcciones… ${geo.done} de ${geo.total}`
            : `${sure.length} de ${clients.length} clientes ubicados · ${doubtful.length} dudosos · Fuente: fichas HubSpot`}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
        <div style={{ flex: '3 1 420px', minWidth: 0 }}>
          {/* isolation keeps Leaflet's high z-indexes under the sidebar */}
          <div ref={boxRef} style={{ height: 460, borderRadius: 10, border: `1px solid ${C.ink15}`, isolation: 'isolate', background: C.ink08 }} />
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, marginTop: 10, fontSize: 12, color: C.ink }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 11, height: 11, borderRadius: 99, background: C.ink }} /> Ubicado
            </span>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={showDoubtful} onChange={(e) => setShowDoubtful(e.target.checked)} />
              <span style={{ width: 9, height: 9, borderRadius: 99, border: `1.5px dashed ${C.ink}` }} /> Dudoso (mejor estimación)
            </label>
            {failed > 0 && !working && (
              <button className="btn" onClick={() => setAttempt((n) => n + 1)}>Reintentar {failed} sin respuesta</button>
            )}
          </div>
        </div>

        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <div className="eyebrow eyebrow-sm" style={{ opacity: 0.55, marginBottom: 10 }}>Clientes por municipio</div>
          {[...top, ...(restCount ? [[`Otros ${towns.length - 12} municipios`, restCount]] : [])].map(([name, n]) => (
            <div key={name} style={{ marginBottom: 9 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, color: C.ink }}>
                <span>{name}</span><strong className="tabular">{n}</strong>
              </div>
              <div style={{ height: 6, borderRadius: 99, background: C.ink08, marginTop: 3 }}>
                <div style={{ width: `${(n / max) * 100}%`, height: '100%', borderRadius: 99, background: C.celeste }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {!working && (missing.length > 0 || doubtful.length > 0) && (
        <details style={{ marginTop: 14, fontSize: 13, color: C.ink }}>
          <summary style={{ cursor: 'pointer' }}>Direcciones por revisar ({missing.length + doubtful.length})</summary>
          <ul style={{ margin: '10px 0 0', paddingLeft: 18, maxHeight: 260, overflowY: 'auto', lineHeight: 1.7 }}>
            {[...missing, ...doubtful].map((c) => (
              <li key={c.key}>
                {c.id
                  ? <a href={`#/clients/${encodeURIComponent(c.id)}`} style={{ color: C.ink }}>{c.guest || 'Sin nombre'}</a>
                  : (c.guest || 'Sin nombre')}
                {' · '}{c.address}{' · '}
                <span style={{ opacity: 0.6 }}>{c.geo ? `¿${c.geo.muni}?` : 'no encontrada'}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div style={{ marginTop: 12, fontSize: 11, opacity: 0.6, lineHeight: 1.6 }}>
        Un punto por cliente (email), con la dirección de su última ficha. «Dudoso»: la calle existe en varios municipios
        y la dirección no indica cuál, o el nombre no coincide del todo; no cuenta en la lista por municipio.
        {noAddress > 0 && ` ${noAddress} sin dirección.`}
      </div>
    </section>
  );
}
