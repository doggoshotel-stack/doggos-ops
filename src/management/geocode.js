// Client address → coordinates, via CartoCiudad (IGN, Spanish government).
//
// Only the address text is ever sent: no names, emails or phones. Results are
// cached in this browser's localStorage, so coordinates of clients' homes never
// reach the repo or the (publicly downloadable) JS bundle.
const API = 'https://www.cartociudad.es/geocoder/api/geocoder';
const CACHE_KEY = 'doggos.geocode.v1';

const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const STREET_TYPES = [
  [/^(c\s*\/|c\.|c\s+de\b|cl\.?\s|calle\b|carrer\b|carre\b)\s*/i, 'calle'],
  [/^(av\s*\/|avda?\.?\s|avd\.?\s|av\.?\s|avenida\b|avinguda\b|avgda\.?\s)\s*/i, 'avenida'],
  [/^(pg\.?\s|pº\s*|p\.º\s*|paseo\b|passeig\b|psg\.?\s)\s*/i, 'paseo'],
  [/^(pl\.?\s|pza\.?\s|pla[cç]a\b|plaza\b)\s*/i, 'plaza'],
  [/^(ptge\.?\s|pje\.?\s|passatge\b|pasaje\b)\s*/i, 'pasaje'],
  [/^(ctra\.?\s*|carretera\b)\s*/i, 'carretera'],
  [/^(rda\.?\s|ronda\b)\s*/i, 'ronda'],
  [/^(rbla\.?\s|rambla\b)\s*/i, 'rambla'],
];
const LINKS = new Set(['de', 'del', 'la', 'el', 'els', 'les', 'los', 'las', 'l', 'd', 'i', 'y', 'n', 'num', 'numero']);
const TYPE_WORDS = new Set(['calle', 'carrer', 'avenida', 'avinguda', 'paseo', 'passeig', 'plaza', 'placa', 'pasaje', 'passatge', 'carretera', 'ronda', 'rambla', 'camino', 'cami', 'urbanizacion']);

const words = (s) => fold(s).split(/[^a-z0-9]+/)
  .filter((w) => w && !LINKS.has(w))
  .map((w) => (w === 'san' || w === 'st' ? 'sant' : w === 'sta' ? 'santa' : w));

/** Split a free-text address into street, number, postcode and trailing text. */
export function parseAddress(raw) {
  let s = String(raw || '').replace(/[\u2018\u2019`´]/g, "'").replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  // Postcode: five digits, sometimes typed without the leading zero (8191).
  let postcode = (s.match(/\b\d{5}\b/) || [])[0] || '';
  if (postcode) s = s.replace(postcode, ' , ');
  // "57 Carrer de Mallorca" → "Carrer de Mallorca 57"
  s = s.trim().replace(/^(\d{1,4})\s+(c\/|calle|carrer|pla[cç]a|plaza|avenida|avinguda|passeig|paseo)([^,\d]*)(.*)$/i, (_, n, t, name, tail) => `${t}${name.trimEnd()} ${n}, ${tail}`);
  let type = '';
  for (const [re, name] of STREET_TYPES) {
    if (re.test(s)) { type = name; s = s.replace(re, ''); break; }
  }
  s = s.replace(/^(de la|de los|de les|del|de|d')\s*/i, '');
  const m = s.match(/^(\D*?[^\d\s,][^\d]*?)[\s,]*(?:\bn(?:[ºo°.]|[uú]m(?:ero)?\.?)*\s*)?(\d{1,4})(?!\d)(.*)$/i);
  const street = (m ? m[1] : s.split(',')[0]).replace(/[\s,.-]+$/, '').trim();
  const number = m ? Number(m[2]) : null;
  const rest = m ? m[3] : s.split(',').slice(1).join(',');
  return { type, street, number, postcode, rest };
}

/** Share of the typed street's words found in the candidate (typo tolerant). */
function streetSimilarity(typed, candidate) {
  const a = words(typed).filter((w) => !TYPE_WORDS.has(w));
  const b = words(candidate).filter((w) => !TYPE_WORDS.has(w));
  if (!a.length || !b.length) return 0;
  const near = (x, y) => x === y || (Math.min(x.length, y.length) >= 4 && editDistance(x, y) <= (Math.max(x.length, y.length) >= 7 ? 2 : 1));
  const hit = a.filter((x) => b.some((y) => near(x, y))).length;
  return (2 * hit) / (a.length + b.length);
}

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

async function request(path, params) {
  const url = `${API}/${path}?${new URLSearchParams(params)}`;
  let res = await fetch(url);
  // The service throws the odd 500 that works a moment later.
  if (res.status >= 500) { await new Promise((ok) => setTimeout(ok, 600)); res = await fetch(url); }
  if (res.status === 204) return [];
  if (!res.ok) throw new Error(`CartoCiudad HTTP ${res.status}`);
  const text = await res.text();
  const data = text ? JSON.parse(text) : [];
  return (Array.isArray(data) ? data : [data]).filter(Boolean);
}
const candidates = (q, filters = {}) => request('candidates', { q, limit: '50', ...filters });
// Street-level hits (no house number) arrive without coordinates.
const hasCoords = (c) => !!(Number(c?.lat) && Number(c?.lng));
const resolve = async (c) => (hasCoords(c) ? c : (await request('find', { q: c.address, id: c.id, type: c.type })).find(hasCoords));
// "2º 1ª", "bajos", "esc. B"… everything after the number that is not a town.
const UNIT_WORDS = new Set(['piso', 'puerta', 'planta', 'pta', 'esc', 'escalera', 'escala', 'bajo', 'bajos', 'baixos', 'bxs', 'bjs', 'atico', 'atic', 'sobreatico', 'entlo', 'entresuelo', 'entresol', 'pral', 'principal', 'casa', 'apt', 'apto', 'nave', 'nau', 'bloque', 'bloc', 'local', 'dcha', 'izq', 'izda', 'spain', 'espana', 'espanya', 'cataluna', 'catalunya', 'cp']);

function townsFrom(rest) {
  return String(rest || '')
    .split(/[,;/]|\s-\s/)
    .map((part) => part
      .split(/\s+/)
      .filter((w) => {
        const f = fold(w).replace(/[^a-z0-9]/g, '');
        return f.length > 1 && !/\d/.test(f) && !UNIT_WORDS.has(f);
      })
      .join(' ').replace(/^[\s.\-]+|[\s.\-]+$/g, ''))
    .filter((part) => part.length >= 3);
}

const muniMatches = (town, c) => {
  const t = words(town); const m = words(c.muni);
  if (!t.length || !m.length) return false;
  return m.every((w) => t.some((x) => x === w || (w.length >= 5 && editDistance(x, w) <= 1)))
    || t.every((w) => m.includes(w));
};

/**
 * Locate one address. Returns { status, lat, lng, muni, postcode }:
 *   ok       – street matched, and the town is known or can only be one
 *   doubtful – the street exists in several towns and none was given, or the
 *              name only half matches; lat/lng is a best guess
 *   none     – nothing usable
 */
export async function geocodeAddress(raw, { lookup = candidates } = {}) {
  const a = parseAddress(raw);
  if (words(a.street).length === 0) return { status: 'none' };
  // "Esplugues de Llobregat, Barcelona": the last one is the province.
  const named = townsFrom(a.rest);
  const specific = named.filter((t) => fold(t) !== 'barcelona');
  const towns = named.length > specific.length ? [...specific, 'Barcelona'] : specific;
  const province = !a.postcode || a.postcode.startsWith('08') ? { provincia_filter: 'Barcelona' } : {};
  // Names that already carry their own street type get no "calle" prefix.
  const typed = /^(gran via|travess|cami\b|camino\b|riera\b|via\b|urb|masia)/.test(fold(a.street)) ? a.street : `${a.type || 'calle'} ${a.street}`;
  const base = `${typed}${a.number ? ` ${a.number}` : ''}`;

  const attempts = [
    ...(a.postcode ? [[base, { cod_postal_filter: a.postcode }]] : []),
    ...towns.map((t) => [`${base}, ${t}`, province]),
    [base, province],
    ...(a.number ? [[typed, a.postcode ? { cod_postal_filter: a.postcode } : province]] : []),
    [a.street, province],
    // A mistyped postcode shouldn't send us to another province.
    ...(province.provincia_filter ? [] : [[base, { provincia_filter: 'Barcelona' }]]),
  ];

  const pool = new Map();
  let best = null;
  for (const [q, filters] of attempts) {
    for (const c of await lookup(q, filters)) {
      if (!['portal', 'callejero', 'carretera'].includes(c.type)) continue;
      const sim = streetSimilarity(a.street, c.address.split(',')[0].replace(/\d+/g, ' '));
      if (sim < 0.6) continue;
      const place = !!((a.postcode && c.postalCode === a.postcode) || towns.some((t) => muniMatches(t, c)));
      const gap = !a.number ? 0 : c.portalNumber ? Math.min(50, Math.abs(a.number - c.portalNumber)) : 50;
      pool.set(`${c.id}|${c.portalNumber}`, { c, sim, place, score: sim * 10 + (place ? 8 : 0) - gap / 25 });
    }
    best = pick([...pool.values()]);
    if (best && best.place && best.sim >= 0.8) break;
    if (best && !a.postcode && !towns.length && best.sim >= 0.99 && best.c.muniCode === '08019') break;
  }
  if (!best) return { status: 'none' };

  const spot = await resolve(best.c);
  if (!spot) return { status: 'none' };

  // Other towns with the same street. If the exact number was found, only towns
  // that also have that number are real alternatives.
  const exact = (x) => !!a.number && x.c.portalNumber === a.number;
  const rivals = new Set([...pool.values()]
    .filter((x) => x.sim >= best.sim - 0.05 && (!exact(best) || exact(x)))
    .map((x) => x.c.muniCode));
  // Barcelona city is the likeliest reading of a bare street name, so another
  // town is never certain while the city has that street too.
  if (best.c.muniCode !== '08019' && [...pool.values()].some((x) => x.c.muniCode === '08019' && x.sim >= best.sim - 0.05)) rivals.add('08019');
  const farNumber = !!a.number && !!best.c.portalNumber && Math.abs(a.number - best.c.portalNumber) > 100;
  const sure = best.sim >= 0.75 && !farNumber && (best.place || (!a.postcode && !towns.length && rivals.size === 1));
  return {
    status: sure ? 'ok' : 'doubtful',
    lat: Number(spot.lat),
    lng: Number(spot.lng),
    muni: best.c.muni.replace(/"/g, "'"),
    postcode: best.c.postalCode || '',
  };
}

// Ties between towns go to Barcelona city, then to the one nearest the hotel
// (Terrassa). Those ties are always reported as doubtful.
function pick(list) {
  const rank = (x) => (x.c.muniCode === '08019' ? 0 : !hasCoords(x.c) ? 99 : 1 + Math.hypot(x.c.lat - 41.563, (x.c.lng - 2.01) * 0.75));
  return list.sort((x, y) => (Math.abs(y.score - x.score) > 0.5 ? y.score - x.score : rank(x) - rank(y)))[0] || null;
}


function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; }
}
function writeCache(cache) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* quota: just look them up again */ }
}

/**
 * Locate many addresses, reusing the cache. Calls onProgress(results, done,
 * total) as they come in; results maps address → geocodeAddress() output.
 * Network failures come back as { status: 'error' } and are not cached.
 */
export async function geocodeAll(addresses, onProgress, signal) {
  const cache = readCache();
  const results = {};
  const todo = [];
  for (const a of new Set(addresses)) (cache[a] ? (results[a] = cache[a]) : todo.push(a));
  const total = todo.length;
  let next = 0; let done = 0;
  onProgress({ ...results }, done, total);
  const worker = async () => {
    while (next < todo.length && !signal?.aborted) {
      const a = todo[next++];
      try { results[a] = cache[a] = await geocodeAddress(a); } catch { results[a] = { status: 'error' }; }
      done += 1;
      if (signal?.aborted) break;
      if (done % 10 === 0 || done === total) { writeCache(cache); onProgress({ ...results }, done, total); }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  writeCache(cache);
}
