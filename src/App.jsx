import { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import { storage } from './storage.js';
import { PMS_NAV, PMS_HOME, isPmsRoute, isPmsNavActive } from './pms/nav.jsx';

// The PMS is its own bundle, loaded only when someone switches to it.
const PmsApp = lazy(() => import('./pms/PmsApp.jsx'));
import MonthlyView from './MonthlyView.jsx';
import TeamSchedule from './schedule/TeamSchedule.jsx';
import ManagementRouter, { ManagementLogin, checkMgmtAuth, clearMgmtAuth, MGMT_NAV } from './management/index.jsx';

/* ============================================================
   DOGGOS · OPS DASHBOARD — v2 (Google Sheets sources)
   Single-file React app. Two modes:
     #kiosk  → wall-mounted iPad view, auto-refreshes every 60s
     #admin  → configure sheet URLs + secret keys
   Data sources:
     1. Mews reservations sheet (booking source of truth)
     2. HubSpot intake form sheet (pet dossier)
   Both fetched via Apps Script web-app endpoints (restricted
   sheets, OAuth handled inside the script).
   ============================================================ */

/* ----------------------- BRAND TOKENS ----------------------- */
const C = {
  cream:    '#EAE8DD',  // gris cálido — primary surface
  ink:      '#21392C',  // verde oscuro — primary ink
  amarillo: '#F5F53D',
  ocre:     '#BFB200',
  celeste:  '#78D9D8',
  lila:     '#AD95E6',
  brick:    '#A23A2A',  // sparingly
  ink80:    '#21392CCC',
  ink15:    '#21392C26',
  ink08:    '#21392C14',
  cream60:  '#EAE8DD99',
};

/* Brand fonts embedded as base64 (Cooper BT Light + GT Zirkon Book/Bold) */
/* Brand fonts loaded from /public/fonts via the @font-face rules in STYLES below. */

const STYLES = `
@font-face {
  font-family: 'Cooper BT';
  src: url('/fonts/CooperBT-Light.ttf') format('truetype');
  font-weight: 300; font-style: normal; font-display: swap;
}
@font-face {
  font-family: 'GT Zirkon';
  src: url('/fonts/GT-Zirkon-Book.woff2') format('woff2');
  font-weight: 400; font-style: normal; font-display: swap;
}
@font-face {
  font-family: 'GT Zirkon';
  src: url('/fonts/GT-Zirkon-Bold.woff2') format('woff2');
  font-weight: 700; font-style: normal; font-display: swap;
}

* { box-sizing: border-box; margin: 0; padding: 0; }
html, body, #root { width: 100%; height: 100%; }

.doggos-app {
  font-family: 'GT Zirkon', system-ui, sans-serif;
  font-size: 16px; line-height: 1.5; letter-spacing: 0.025em;
  color: ${C.ink}; background: ${C.cream};
  -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;
  font-variant-numeric: lining-nums;
}
.doggos-app * { box-sizing: border-box; }

.display { font-family: 'Cooper BT', Georgia, serif; font-weight: 300; line-height: 0.98; letter-spacing: 0.005em; }
.eyebrow {
  font-family: 'GT Zirkon', sans-serif; font-weight: 700;
  font-size: 11px; letter-spacing: 0.22em; text-transform: uppercase;
  color: ${C.ink};
}
.eyebrow-sm { font-size: 10px; letter-spacing: 0.2em; }
.tabular { font-variant-numeric: tabular-nums lining-nums; }

.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 10px;
  font-family: 'GT Zirkon', sans-serif; font-weight: 700;
  font-size: 12px; letter-spacing: 0.22em; text-transform: uppercase;
  padding: 14px 26px; border-radius: 999px;
  border: 1.5px solid ${C.ink};
  background: ${C.ink}; color: ${C.cream};
  cursor: pointer; text-decoration: none;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
              background 220ms ease, color 220ms ease;
}
.btn:hover { background: ${C.amarillo}; color: ${C.ink}; border-color: ${C.amarillo}; }
.btn:active { transform: translateY(2px); }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }
.btn:disabled:hover { background: ${C.ink}; color: ${C.cream}; border-color: ${C.ink}; transform: none; }
.btn.secondary { background: transparent; color: ${C.ink}; }
.btn.secondary:hover { background: ${C.ink}; color: ${C.cream}; border-color: ${C.ink}; }
.btn.celeste { background: ${C.celeste}; color: ${C.ink}; border-color: ${C.celeste}; }
.btn.celeste:hover { background: ${C.amarillo}; border-color: ${C.amarillo}; }
.btn.danger { background: transparent; color: ${C.brick}; border-color: ${C.brick}; }
.btn.danger:hover { background: ${C.brick}; color: ${C.cream}; }
.btn.sm { padding: 8px 16px; font-size: 11px; }

.pastilla {
  display: inline-flex; align-items: center; gap: 6px;
  font-family: 'GT Zirkon', sans-serif; font-weight: 700;
  font-size: 10px; letter-spacing: 0.18em; text-transform: uppercase;
  padding: 4px 10px; border-radius: 999px; white-space: nowrap;
  background: ${C.amarillo}; color: ${C.ink};
}
.pastilla.celeste { background: ${C.celeste}; }
.pastilla.lila { background: ${C.lila}; }
.pastilla.ocre { background: ${C.ocre}; color: ${C.ink}; }
.pastilla.outline { background: transparent; border: 1.5px solid ${C.ink}; }
.pastilla.outline-celeste { background: transparent; border: 1.5px solid ${C.celeste}; color: ${C.celeste}; }
.pastilla.dark { background: ${C.ink}; color: ${C.amarillo}; }
.pastilla.brick { background: ${C.brick}; color: ${C.cream}; }
.pastilla.lg { font-size: 11px; padding: 6px 14px; }

.tile {
  display: flex; flex-direction: column;
  border-radius: 20px; border: 1.5px solid ${C.ink};
  background: ${C.cream}; color: ${C.ink};
  overflow: hidden;
}
.tile.dark { background: ${C.ink}; color: ${C.cream}; border-color: ${C.ink}; }

.row {
  display: flex; flex-direction: column; gap: 4px;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1.5px solid ${C.ink};
  background: ${C.cream};
  transition: background 200ms ease;
}
.row.celeste-tint { background: rgba(120, 217, 216, 0.12); }
.row.amarillo-tint { background: rgba(245, 245, 61, 0.14); }
.row.clickable { cursor: pointer; transition: background 200ms ease, box-shadow 160ms ease; }
.row.clickable:hover { box-shadow: 0 0 0 1.5px ${C.ink}; }

.dot { display: inline-block; width: 7px; height: 7px; border-radius: 999px; }
.dot.pulse { animation: pulse 2.4s ease-in-out infinite; }
@keyframes pulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
@keyframes slide-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.fade-in { animation: slide-in 0.4s cubic-bezier(0.22, 1, 0.36, 1) both; }

.doggos-app ::-webkit-scrollbar { width: 6px; height: 6px; }
.doggos-app ::-webkit-scrollbar-track { background: transparent; }
.doggos-app ::-webkit-scrollbar-thumb { background: ${C.ink15}; border-radius: 3px; }
.doggos-app ::-webkit-scrollbar-thumb:hover { background: ${C.ink}; }

.input {
  font-family: 'GT Zirkon', sans-serif; font-weight: 400;
  background: ${C.cream}; color: ${C.ink};
  border: 1.5px solid ${C.ink}; border-radius: 12px;
  padding: 10px 14px; font-size: 14px; outline: none;
  width: 100%;
  transition: background 200ms ease;
}
.input:focus { background: rgba(245, 245, 61, 0.15); }
.input.mono { font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 12px; }

.empty-overlay {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  background: rgba(234, 232, 221, 0.92); pointer-events: none; z-index: 50;
}
.empty-card {
  pointer-events: auto;
  background: ${C.cream}; border: 1.5px solid ${C.ink}; border-radius: 20px;
  padding: 36px 40px; max-width: 480px; text-align: center;
}

.code-block {
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  font-size: 12px; line-height: 1.6;
  background: ${C.ink}; color: ${C.cream};
  padding: 16px 18px; border-radius: 12px;
  white-space: pre-wrap; word-break: break-all;
  overflow-x: auto;
}
`;

/* ----------------------- helpers ----------------------- */

const pad2 = (n) => String(n).padStart(2, '0');
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
const dateKey = (d) => {
  if (!d) return null;
  const x = d instanceof Date ? d : new Date(d);
  if (isNaN(x.getTime())) return null;
  return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`;
};
const SHEET_ERR_RE = /^#(REF|N\/A|VALUE|NAME|NUM|DIV\/0|ERROR|NULL|GETTING_DATA|SPILL)[!?]?$/i;
const sanitizeText = (v) => {
  if (v == null) return '';
  const s = String(v).trim();
  if (!s || SHEET_ERR_RE.test(s)) return '';
  return s;
};
const MONTH_NAMES = {
  ene:0, jan:0, feb:1, mar:2, abr:3, apr:3, may:4,
  jun:5, jul:6, ago:7, aug:7, sep:8, oct:9, nov:10, dic:11, dec:11,
};
const parseDate = (v) => {
  if (!v) return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  const s = String(v).trim();
  if (!s || SHEET_ERR_RE.test(s)) return null;
  const iso = new Date(s);
  if (!isNaN(iso.getTime())) return iso;
  // DD/MM/YYYY or DD-MM-YYYY
  const m = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})(?:[\sT](\d{1,2}):(\d{2}))?/);
  if (m) {
    const [, d, mo, y, h, min] = m;
    const yr = y.length === 2 ? 2000 + Number(y) : Number(y);
    const dt = new Date(yr, Number(mo) - 1, Number(d), Number(h || 0), Number(min || 0));
    if (!isNaN(dt.getTime())) return dt;
  }
  // Calendly format: "HH:MM - <weekday>, DD <Month> YYYY (timezone)"
  const cal = s.match(/^(\d{1,2}):(\d{2})\s*-\s*\w+,?\s*(\d{1,2})\s+(\w+)\s+(\d{4})/i);
  if (cal) {
    const [, h, min, day, monStr, year] = cal;
    const monKey = monStr.slice(0, 3).toLowerCase();
    const month = MONTH_NAMES[monKey];
    if (month != null) {
      const dt = new Date(Number(year), month, Number(day), Number(h), Number(min));
      if (!isNaN(dt.getTime())) return dt;
    }
  }
  return null;
};
const combineDateTime = (date, timeStr) => {
  if (!date) return null;
  const out = new Date(date);
  if (!timeStr) return out;
  const m = String(timeStr).match(/(\d{1,2}):(\d{2})/);
  if (m) out.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return out;
};
const parseNumber = (v) => {
  if (v == null || v === '') return 0;
  const n = Number(String(v).replace(/[^\d.,-]/g, '').replace(',', '.'));
  return isNaN(n) ? 0 : n;
};
const parseList = (v) => {
  if (!v) return [];
  return String(v)
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter((s) => s && s.toLowerCase() !== 'no' && s.toLowerCase() !== 'ninguna' && s.toLowerCase() !== 'ninguno' && s.toLowerCase() !== 'n/a');
};
const isYes = (v) => {
  if (!v) return false;
  const s = String(v).toLowerCase().trim();
  return s === 'sí' || s === 'si' || s === 'yes' || s === 'true' || s === '1' || s === 'x';
};
const normEmail = (v) => String(v || '').toLowerCase().trim();
const normName = (v) =>
  String(v || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a || !b) return Math.max((a || '').length, (b || '').length);
  if (Math.abs(a.length - b.length) > 2) return 99;
  const n = b.length;
  const dp = new Array(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[n];
}
const pct = (n) => `${Math.round(n)}%`;
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

/* ----------------------- row parsers ----------------------- */

// Mews rate name (column AF, e.g. "Día de Guardería - Con Transporte").
// Rates are suffixed "- Con Transporte" (we pick up / drop off the dog) or
// "- Sin Transporte" (owner handles it). Header varies across exports, so we
// try the known names, then fall back to any value shaped like that rate label.
const RATE_HEADERS = ['Rate', 'Rate name', 'Rate Name', 'Tarifa', 'Nombre de tarifa', 'Nombre de la tarifa'];
function pickRateName(row) {
  for (const k of RATE_HEADERS) {
    if (row[k] != null && String(row[k]).trim() !== '') return String(row[k]).trim();
  }
  for (const v of Object.values(row)) {
    // Dash-anchored so free-text notes ("viene con transporte propio") don't match.
    if (typeof v === 'string' && /-\s*(con|sin)\s*transporte\b/i.test(v)) return v.trim();
  }
  return '';
}
// "Con Transporte" = needs transport; "Sin Transporte" = does not.
function rateNeedsTransport(rateName) {
  return /\bcon\s*transporte\b/i.test(String(rateName || ''));
}

function parseHubSpotRow(row) {
  const arrDate = parseDate(row['Entrada (Check-in)']);
  const arrTime = row['Hora Estimada Entrada (Check-in)'];
  const depDate = parseDate(row['Salida (Check-out)']);
  const depTime = row['Hora Estimada Salida (check-out)'];
  const arrival = combineDateTime(arrDate, arrTime);
  const departure = combineDateTime(depDate, depTime);

  const drugName = row['Nombre del fármaco'] || '';
  const dose = row['Dosis'] || '';
  const schedule = row['Días de las dosis'] || '';
  const medications = drugName ? [{ name: drugName, dose, schedule }] : [];

  return {
    source: 'hubspot',
    id: row['Conversion ID'] || row['Contact ID'] || '',
    guest: `${row.Nombre || ''} ${row.Apellidos || ''}`.trim(),
    email: normEmail(row.Correo || row['Contact email']),
    phone: row['Número de teléfono de WhatsApp'] || '',
    address: sanitizeText(row.Dirección),
    pickup: row['Persona autorizada para recogida/entrega'] || '',
    pet: row['Nombre del perro'] || '',
    breed: row.Raza || '',
    size: row.Tamaño || '',
    sex: row.Sexo || '',
    weight: row['Peso (kg)'] || '',
    age: row.Edad || '',
    birthDate: row['Fecha de nacimiento'] || '',
    chip: row['Número de chip'] || '',
    healthCard: row['Número de Cartilla Sanitaria'] || '',
    sterilized: isYes(row.Esterilizado),
    lastVaccination: row['Última vacunación polivalente'] || '',
    arrival,
    departure,
    service: row.Servicio || '',
    transport: isYes(row.Transporte) || (!!row.Transporte && String(row.Transporte).trim() !== ''),
    allergies: parseList(row.Alergias),
    pathologies: parseList(row.Patologias),
    medications,
    medicalNotes: row['Observaciones medicas'] || '',
    insurer: row['Compañía aseguradora'] || '',
    foodType: row['Tipo de comida'] || '',
    foodBrand: row['Marca de comida'] || '',
    foodAmount: row['Cantidad diaria (gramos)'] || '',
    foodFrequency: row['Frecuencia de comidas'] || '',
    foodSchedule: row['Horario habitual'] || '',
    treats: row['Premios/snacks'] || '',
    prohibitedFoods: row['Alimentos prohibidos'] || '',
    supplements: row['Suplementos'] || '',
    rituals: row['Rituales o costumbres'] || '',
    notes: row.Observaciones || '',
    vetClinic: row['Clínica habitual'] || '',
    vetAddress: row['Dirección (2)'] || '',
    vetPhone: row['Teléfono clinica'] || '',
    emergency1: row['Contacto emergencia 1'] || '',
    emergency2: row['Contacto emergencia 2'] || '',
    submittedAt: parseDate(row['Conversion Date']),
    authorizedMedical: isYes(row['Autorizo tratamiento veterinario de urgencia cuando doggos lo considere necesario y asumo sus costes.']),
    authorizedMedication: isYes(row['Autorizo administración de medicación conforme a las instrucciones aportadas.']),
    authorizedTransport: isYes(row['Autorizo transporte contratado.']),
    authorizedImages: isYes(row['Autorizo uso de imágenes con fines informativos/publicitarios.']),
  };
}

/* ----------------------- merge ----------------------- */

function mergeReservations(mewsList, hubspotList) {
  // Index HubSpot by email and by normalized name (most recent submission wins).
  const hubByEmail = new Map();
  const hubByName = new Map();
  for (const h of hubspotList) {
    if (h.email) {
      const existing = hubByEmail.get(h.email);
      if (!existing || (h.submittedAt?.getTime() || 0) > (existing.submittedAt?.getTime() || 0)) {
        hubByEmail.set(h.email, h);
      }
    }
    const nm = normName(h.guest);
    if (nm) {
      const existing = hubByName.get(nm);
      if (!existing || (h.submittedAt?.getTime() || 0) > (existing.submittedAt?.getTime() || 0)) {
        hubByName.set(nm, h);
      }
    }
  }
  const hubNamesArr = Array.from(hubByName.entries()); // [name, record][] for fuzzy fallback

  const merged = mewsList.map((m) => {
    let h = null;
    let confidence = 'none';
    if (m.email && hubByEmail.has(m.email)) {
      h = hubByEmail.get(m.email);
      confidence = 'high';
    } else {
      const mNorm = normName(m.guest);
      if (mNorm && hubByName.has(mNorm)) {
        h = hubByName.get(mNorm);
        confidence = 'medium';
      } else if (mNorm) {
        let best = null;
        let bestDist = 3;
        for (const [hubName, hubRec] of hubNamesArr) {
          const d = levenshtein(mNorm, hubName);
          if (d < bestDist) { bestDist = d; best = hubRec; }
        }
        if (best && bestDist <= 2) {
          h = best;
          confidence = 'low';
        }
      }
    }
    return {
      ...m,
      pet: h?.pet || '',
      breed: h?.breed || '',
      size: h?.size || '',
      weight: h?.weight || '',
      sex: h?.sex || '',
      age: h?.age || '',
      address: h?.address || m.address || '',
      phone: h?.phone || m.phone || '',
      sterilized: h?.sterilized,
      transport: h?.transport || false,
      allergies: h?.allergies || [],
      pathologies: h?.pathologies || [],
      medications: h?.medications || [],
      medicalNotes: h?.medicalNotes || '',
      foodType: h?.foodType || '',
      foodBrand: h?.foodBrand || '',
      foodAmount: h?.foodAmount || '',
      foodFrequency: h?.foodFrequency || '',
      foodSchedule: h?.foodSchedule || '',
      treats: h?.treats || '',
      prohibitedFoods: h?.prohibitedFoods || '',
      supplements: h?.supplements || '',
      rituals: h?.rituals || '',
      vetClinic: h?.vetClinic || '',
      vetPhone: h?.vetPhone || '',
      emergency1: h?.emergency1 || '',
      emergency2: h?.emergency2 || '',
      submittedAt: h?.submittedAt || null,
      hubspotId: h?.id || null,
      _hasHubspot: !!h,
      _matchConfidence: confidence,
      _hubspot: h || null,
    };
  });

  // Pending: HubSpot records that didn't match any Mews booking and have a future check-in.
  const matchedHubIds = new Set(merged.filter((r) => r._hubspot).map((r) => r._hubspot.id));
  const matchedEmails = new Set(merged.filter((r) => r._hasHubspot && r.email).map((r) => r.email));
  const matchedNames = new Set(merged.filter((r) => r._hasHubspot).map((r) => normName(r.guest)));
  const now = new Date();
  const pending = hubspotList.filter((h) => {
    if (matchedHubIds.has(h.id)) return false;
    if (h.email && matchedEmails.has(h.email)) return false;
    if (matchedNames.has(normName(h.guest))) return false;
    return h.arrival && h.arrival >= now;
  });

  return { merged, pending };
}

/* ----------------------- structured alerts ----------------------- */

const ALERT_STYLES = {
  medical:   { label: 'Médico',          pastilla: 'pastilla',         tint: 'amarillo-tint', priority: 0 },
  allergy:   { label: 'Alergia',         pastilla: 'pastilla',         tint: 'amarillo-tint', priority: 1 },
  pathology: { label: 'Patología',       pastilla: 'pastilla ocre',    tint: 'amarillo-tint', priority: 2 },
  neutered:  { label: 'No esterilizado', pastilla: 'pastilla ocre',    tint: '',              priority: 3 },
  behavior:  { label: 'Manejo',          pastilla: 'pastilla ocre',    tint: '',              priority: 4 },
  diet:      { label: 'Dieta',           pastilla: 'pastilla celeste', tint: 'celeste-tint',  priority: 5 },
  transport: { label: 'Transporte',      pastilla: 'pastilla celeste', tint: '',              priority: 6 },
  earlyCheckin: { label: 'Early Check-in',    pastilla: 'pastilla outline', tint: '',          priority: 7 },
  lateCheckout: { label: 'Salida tardía', pastilla: 'pastilla outline-celeste', tint: '',     priority: 8 },
  vip:       { label: 'VIP',             pastilla: 'pastilla lila',    tint: '',              priority: 9 },
};

function detectAlerts(record) {
  const alerts = [];

  // Medical (structured)
  if (record.medications?.length > 0 && record.medications[0].name) {
    const m = record.medications[0];
    const detail = [m.name, m.dose, m.schedule].filter(Boolean).join(' · ');
    alerts.push({ type: 'medical', detail });
  }

  // Allergies (structured)
  if (record.allergies?.length > 0) {
    alerts.push({ type: 'allergy', detail: record.allergies.join(', ') });
  }

  // Pathologies (structured)
  if (record.pathologies?.length > 0) {
    alerts.push({ type: 'pathology', detail: record.pathologies.join(', ') });
  }

  // Not neutered — only fires when we have HubSpot data that explicitly says no
  if (record._hasHubspot && record.sterilized === false) {
    alerts.push({ type: 'neutered', detail: 'Sin esterilizar' });
  }

  // Diet (structured)
  if (record.prohibitedFoods && record.prohibitedFoods.trim()) {
    alerts.push({ type: 'diet', detail: `Prohibido: ${record.prohibitedFoods}` });
  }

  // Transport — read from Mews products (HubSpot transport is stale across bookings)
  const products = String(record.products || '');
  const transportLegs = [];
  if (/transporte\s*ida/i.test(products)) transportLegs.push('Ida');
  if (/transporte\s*vuelta/i.test(products)) transportLegs.push('Vuelta');
  if (transportLegs.length > 0) {
    alerts.push({ type: 'transport', detail: transportLegs.join(' + ') });
  }

  // Early check-in — Mews product line "Llegada temprana de tu perro" (08:15)
  if (/llegada\s*tempran/i.test(products)) {
    alerts.push({ type: 'earlyCheckin', detail: 'Llegada temprana (08:15)' });
  }

  // Late checkout — Mews product line "Salida tardía de tu perro"
  if (/salida\s*tard/i.test(products)) {
    alerts.push({ type: 'lateCheckout', detail: 'Salida tardía contratada' });
  }

  // Behavior (keyword scan — no structured field)
  const behaviorKeywords = ['agresiv', 'reactiv', 'mord', 'miedo', 'fearful', 'ansied', 'separac', 'no socializ'];
  const allText = [record.notes, record.medicalNotes, record.rituals].filter(Boolean).join(' ').toLowerCase();
  if (behaviorKeywords.some((kw) => allText.includes(kw))) {
    const sample = record.rituals || record.notes || record.medicalNotes;
    alerts.push({ type: 'behavior', detail: sample || 'Ver observaciones' });
  }

  // VIP (heuristic)
  const vipKeywords = ['vip', 'preferred', 'premium', 'recurrent', 'habitual'];
  if (vipKeywords.some((kw) => allText.includes(kw)) || (record.products && /VIP|Premium/i.test(record.products))) {
    alerts.push({ type: 'vip', detail: 'Cliente recurrente' });
  }

  alerts.sort((a, b) => ALERT_STYLES[a.type].priority - ALERT_STYLES[b.type].priority);
  return alerts;
}

const topAlertTint = (alerts) => {
  if (!alerts || alerts.length === 0) return '';
  return ALERT_STYLES[alerts[0].type]?.tint || '';
};

/* ----------------------- fetch ----------------------- */

async function fetchSheet(url, key) {
  if (!url) throw new Error('URL no configurada');
  const fullUrl = `${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(key || '')}`;
  let res;
  try {
    res = await fetch(fullUrl, { redirect: 'follow' });
  } catch (e) {
    throw new Error(`Red: ${e.message}`);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let data;
  try {
    data = await res.json();
  } catch (e) {
    throw new Error('Respuesta no es JSON válido (revisa el script)');
  }
  if (data && data.error) throw new Error(`Apps Script: ${data.error}`);
  if (!Array.isArray(data)) throw new Error('Respuesta no es un array');
  return data;
}

// Per-dog editable extras (photo + comments) live in the `dog_extras` tab of
// the HubSpot sheet, served by the same Apps Script bridge. Keyed by HubSpot id.
async function fetchDogExtras(url, key) {
  const rows = await fetchSheet(`${url}${url.includes('?') ? '&' : '?'}sheet=dog_extras`, key);
  const map = {};
  for (const row of rows) {
    const id = row.dog_id != null ? String(row.dog_id).trim() : '';
    if (!id) continue;
    map[id] = {
      comments: row.comments != null ? String(row.comments) : '',
      photo: row.photo != null ? String(row.photo) : '',
      updatedAt: row.updated_at || '',
    };
  }
  return map;
}

// POST as text/plain so the browser skips the CORS preflight (Apps Script
// can't answer one). We still try to read the JSON reply; if CORS blocks the
// read it throws and the caller treats the write as fire-and-forget, with the
// next refresh reconciling state.
async function saveDogExtras(url, key, dogId, { comments, photo }) {
  if (!url || !dogId) throw new Error('Falta URL o dog_id');
  const res = await fetch(url, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ key: key || '', dog_id: dogId, comments: comments || '', photo: photo || '' }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data && data.error) throw new Error(`Apps Script: ${data.error}`);
  return data;
}

// The ops room board lives in the `room_board` tab of the HubSpot sheet, served
// by the same proxy. Keyed by Mews confirmation number.
async function fetchRoomBoard(url, key) {
  const rows = await fetchSheet(`${url}${url.includes('?') ? '&' : '?'}sheet=room_board`, key);
  const map = {};
  for (const row of rows) {
    const id = row.reservation != null ? String(row.reservation).trim() : '';
    if (!id) continue;
    map[id] = {
      room: row.room != null ? String(row.room).trim() : '',
      feed_9: row.feed_9 != null ? String(row.feed_9) : '',
      feed_14: row.feed_14 != null ? String(row.feed_14) : '',
      feed_20: row.feed_20 != null ? String(row.feed_20) : '',
      med_note: row.med_note != null ? String(row.med_note) : '',
      updatedAt: row.updated_at || '',
    };
  }
  return map;
}

// Partial upsert — send only the fields that changed ({room} on a move,
// {feed_9} on a feed edit). Fire-and-forget; next refresh reconciles.
async function saveRoomBoard(url, key, reservation, patch) {
  if (!url || !reservation) throw new Error('Falta URL o reservation');
  const res = await fetch(url, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ key: key || '', action: 'saveRoomBoard', reservation, ...patch }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data && data.error) throw new Error(`Apps Script: ${data.error}`);
  return data;
}

/* ----------------------- demo data ----------------------- */

const offsetDate = (days, hours = 12, minutes = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hours, minutes, 0, 0);
  return d;
};

function buildDemoRow(opts) {
  return {
    source: 'mews',
    id: opts.id, confirmation: opts.id,
    guest: opts.guest, email: opts.email || '',
    arrival: opts.arrival, departure: opts.departure,
    service: opts.service || 'Hotel', spaceType: opts.spaceType || 'Suite estándar',
    rate: opts.rate || 58, amount: opts.amount || 290,
    notes: opts.notes || '', origin: 'web',
    products: opts.products || '', rateName: opts.rateName || '', personCount: 1, enterprise: 'doggos',
    pet: opts.pet || '', breed: opts.breed || '', size: opts.size || '',
    weight: opts.weight || '',
    transport: opts.transport || false,
    allergies: opts.allergies || [],
    pathologies: opts.pathologies || [],
    medications: opts.medications || [],
    medicalNotes: opts.medicalNotes || '',
    foodBrand: opts.foodBrand || '', foodAmount: opts.foodAmount || '',
    foodFrequency: opts.foodFrequency || '',
    prohibitedFoods: opts.prohibitedFoods || '',
    rituals: opts.rituals || '',
    vetClinic: opts.vetClinic || '', vetPhone: opts.vetPhone || '',
    emergency1: opts.emergency1 || '', emergency2: opts.emergency2 || '',
    _hasHubspot: opts._hasHubspot !== false,
  };
}

const DEMO_DATA = [
  // Today's arrivals
  buildDemoRow({ id: 'AAA-1042', guest: 'Pérez Soler', email: 'perez@example.com', pet: 'Luna', breed: 'Golden Retriever', size: 'Grande', weight: '28', arrival: offsetDate(0, 9), departure: offsetDate(5, 11), rate: 57, amount: 285, foodBrand: 'Acana', foodAmount: '350', notes: 'Muy sociable.' }),
  buildDemoRow({ id: 'AAA-1043', guest: 'Martí Vila', email: 'marti@example.com', pet: 'Toby', breed: 'Bulldog Francés', size: 'Mediano', weight: '12', arrival: offsetDate(0, 10), departure: offsetDate(3, 11), rate: 65, amount: 195, transport: true, products: 'Llegada temprana de tu perro', notes: 'Roncador, lo saben.' }),
  buildDemoRow({ id: 'AAA-1044', guest: 'López Bernat', email: 'lopez@example.com', pet: 'Coco', breed: 'Caniche', size: 'Pequeño', weight: '8', arrival: offsetDate(0, 11), departure: offsetDate(7, 11), rate: 67, amount: 469, spaceType: 'Suite médica', pathologies: ['Diabetes'], medications: [{ name: 'Insulina', dose: '10 UI', schedule: '2x/día (mañana y noche)' }] }),
  buildDemoRow({ id: 'AAA-1045', guest: 'Rovira Casals', email: 'rovira@example.com', pet: 'Mia', breed: 'Bichón Maltés', size: 'Pequeño', weight: '5', arrival: offsetDate(0, 14), departure: offsetDate(4, 11), rate: 62, amount: 248, allergies: ['Pollo'], prohibitedFoods: 'pollo y derivados', foodBrand: 'Pienso hipoalergénico (aporta el dueño)' }),
  buildDemoRow({ id: 'AAA-1046', guest: 'Vidal Puig', email: 'vidal@example.com', pet: 'Rocky', breed: 'Pastor Alemán', size: 'Grande', weight: '34', arrival: offsetDate(0, 16), departure: offsetDate(2, 11), rate: 72, amount: 144, spaceType: 'Suite solo', notes: 'Reactivo con otros perros macho. Pasear solo.', rituals: 'Caminata individual por la mañana.' }),
  buildDemoRow({ id: 'AAA-1047', guest: 'Garcia Roca', email: 'garcia@example.com', pet: 'Brisa', breed: 'Labrador', size: 'Grande', weight: '26', arrival: offsetDate(0, 17), departure: offsetDate(10, 11), rate: 72, amount: 720, spaceType: 'Suite premium', products: 'VIP', notes: 'Cliente habitual desde 2023. Mantener kong en cama.' }),

  // Today's departures
  buildDemoRow({ id: 'AAA-1031', guest: 'Soler Mas', email: 'soler@example.com', pet: 'Max', breed: 'Beagle', size: 'Mediano', weight: '14', arrival: offsetDate(-5, 10), departure: offsetDate(0, 11), rate: 58, amount: 290, notes: 'Padre vendrá a recoger antes de las 11h.' }),
  buildDemoRow({ id: 'AAA-1032', guest: 'Ruiz Bosch', email: 'ruiz@example.com', pet: 'Bella', breed: 'Caniche toy', size: 'Pequeño', weight: '4', arrival: offsetDate(-3, 14), departure: offsetDate(0, 12), rate: 58, amount: 174, notes: 'Dejar baño antes de salir.' }),
  buildDemoRow({ id: 'AAA-1033', guest: 'Casas Verdú', email: 'casas@example.com', pet: 'Hugo', breed: 'Setter', size: 'Grande', weight: '22', arrival: offsetDate(-7, 16), departure: offsetDate(0, 17), rate: 67, amount: 469 }),

  // In-house (continuing)
  buildDemoRow({ id: 'AAA-1034', guest: 'Mendoza Coll', pet: 'Nala', breed: 'Husky', size: 'Grande', weight: '24', arrival: offsetDate(-2, 10), departure: offsetDate(2, 11), rate: 58, amount: 232, foodBrand: 'Acana', foodAmount: '600', foodFrequency: '2' }),
  buildDemoRow({ id: 'AAA-1035', guest: 'Torres Riba', pet: 'Simba', breed: 'Border Collie', size: 'Mediano', weight: '18', arrival: offsetDate(-4, 11), departure: offsetDate(1, 11), rate: 58, amount: 290, notes: 'Mucha energía. Sesión de juego extra.', foodAmount: '450', foodFrequency: '3' }),
  buildDemoRow({ id: 'AAA-1036', guest: 'Navarro Pla', pet: 'Lola', breed: 'Carlino', size: 'Pequeño', weight: '8', arrival: offsetDate(-1, 9), departure: offsetDate(6, 11), rate: 58, amount: 406, pathologies: ['Síndrome braquicefálico'], notes: 'Cuidado con el calor.' }),
  buildDemoRow({ id: 'AAA-1037', guest: 'Esteve Roig', pet: 'Thor', breed: 'Mastín', size: 'Gigante', weight: '52', arrival: offsetDate(-3, 10), departure: offsetDate(4, 11), rate: 75, amount: 525, spaceType: 'Suite XL' }),
  buildDemoRow({ id: 'AAA-1038', guest: 'Font Sabaté', pet: 'Maya', breed: 'Mestiza', size: 'Pequeño', weight: '6', arrival: offsetDate(-2, 14), departure: offsetDate(3, 11), rate: 58, amount: 290, notes: 'Ansiedad por separación.', rituals: 'Le calma una mantita azul que aporta el dueño.' }),
  buildDemoRow({ id: 'AAA-1039', guest: 'Bosch Ferrer', pet: 'Olivia', breed: 'Labrador', size: 'Grande', weight: '27', arrival: offsetDate(-5, 16), departure: offsetDate(2, 11), rate: 58, amount: 406, notes: 'VIP, viene cada mes.' }),
  buildDemoRow({ id: 'AAA-1040', guest: 'Ribas Camps', pet: 'Zeus', breed: 'Dóberman', size: 'Grande', weight: '36', arrival: offsetDate(-1, 11), departure: offsetDate(8, 11), rate: 58, amount: 522, medications: [{ name: 'Cosequin DS', dose: '1 cápsula', schedule: 'con la cena' }], pathologies: ['Displasia de cadera'], foodAmount: '400', foodFrequency: '2' }),
  buildDemoRow({ id: 'AAA-1041', guest: 'Vives Pons', pet: 'Pepa', breed: 'Schnauzer', size: 'Mediano', weight: '11', arrival: offsetDate(-2, 9), departure: offsetDate(5, 11), rate: 58, amount: 406 }),

  // Future
  buildDemoRow({ id: 'AAA-1048', guest: 'Pujol Riera', pet: 'Kira', breed: 'Akita', size: 'Grande', weight: '29', arrival: offsetDate(1, 10), departure: offsetDate(6, 11), rate: 58, amount: 290 }),
  buildDemoRow({ id: 'AAA-1049', guest: 'Serra Boix', pet: 'Boby', breed: 'Yorkshire', size: 'Pequeño', weight: '4', arrival: offsetDate(1, 14), departure: offsetDate(4, 11), rate: 58, amount: 174 }),
  buildDemoRow({ id: 'AAA-1050', guest: 'Camps Oliva', pet: 'Duna', breed: 'Galgo', size: 'Grande', weight: '24', arrival: offsetDate(2, 10), departure: offsetDate(9, 11), rate: 58, amount: 406, notes: 'Recientemente adoptado. Miedo a ruidos fuertes.', rituals: 'Necesita un espacio tranquilo, lejos de zonas de juego.' }),

  // Daycare with transport — rate name carries "Con Transporte" (no product lines).
  buildDemoRow({ id: 'AAA-1051', guest: 'Blanco Serra', email: 'blanco@example.com', pet: 'Nube', breed: 'Border Collie', size: 'Mediano', weight: '15', arrival: offsetDate(1, 9), departure: offsetDate(1, 18), rate: 32, amount: 32, service: 'Guardería', spaceType: 'Guardería', rateName: 'Día de Guardería - Con Transporte', notes: 'Guardería con recogida y entrega.' }),
];

// A few dogs pre-placed on the board (keyed by confirmation number), the rest
// land in the "Sin asignar" tray. AAA-1034 has a feed override on the 9h slot.
const DEMO_ROOM_BOARD = {
  'AAA-1034': { room: '3', feed_9: '350', feed_14: '', feed_20: '', med_note: '', updatedAt: '' },
  'AAA-1035': { room: '3', feed_9: '', feed_14: '', feed_20: '', med_note: '', updatedAt: '' }, // sibling sharing room 3
  'AAA-1040': { room: 'B', feed_9: '', feed_14: '', feed_20: '', med_note: '', updatedAt: '' },
  'AAA-1037': { room: 'F', feed_9: '', feed_14: '', feed_20: '', med_note: '', updatedAt: '' },
};

const DEMO_PENDING = 2; // pretend 2 HubSpot intakes without Mews bookings

const DEMO_CALENDLY = [
  { source: 'calendly', id: 'cal-1', eventType: 'visita-30min', eventName: 'Visita Doggos · 30 min', host: 'Alan García', time: offsetDate(0, 11), location: 'Doggos Ullastrell', invitee: 'Carla Domènech', email: 'carla.d@example.com', kind: 'visit' },
  { source: 'calendly', id: 'cal-2', eventType: 'llamada-descubrimiento', eventName: 'Llamada de descubrimiento', host: 'Laura Ellison', time: offsetDate(0, 16), location: 'Google Meet', meetingUrl: 'https://meet.google.com/...', invitee: 'Marc Olivé', email: 'marc.o@example.com', kind: 'call' },
  { source: 'calendly', id: 'cal-3', eventType: 'visita-30min', eventName: 'Visita Doggos · 30 min', host: 'Alan García', time: offsetDate(1, 10, 30), location: 'Doggos Ullastrell', invitee: 'Anna Puig', email: 'anna@example.com', kind: 'visit' },
  { source: 'calendly', id: 'cal-4', eventType: 'consulta-adiestramiento', eventName: 'Consulta adiestramiento', host: 'Stephanie Roca', time: offsetDate(1, 15), location: 'Doggos Ullastrell', invitee: 'Jordi Vives', email: 'jordi.v@example.com', kind: 'other' },
  { source: 'calendly', id: 'cal-5', eventType: 'llamada-onboarding', eventName: 'Llamada onboarding nuevo cliente', host: 'Laura Ellison', time: offsetDate(1, 17), location: 'Zoom', meetingUrl: 'https://zoom.us/...', invitee: 'Pol Carreras', email: 'pol@example.com', kind: 'call' },
];

// Synthetic bridge (Mews "vista mensual") rows for demoing the Management P&L.
// Each booking gets a created timestamp = arrival − lead, and we only emit
// bookings already created as of `now`, so future months come out partially
// booked — letting the pace/forecast model project their close. Opening was
// Oct 2025, so no created date is earlier than that.
function buildDemoBridge(now = new Date()) {
  const open = new Date(2025, 9, 1);
  const leads = [110, 75, 52, 40, 30, 22, 16, 11, 7, 4, 2, 1];
  const out = [];
  let n = 7000;
  for (let m = 0; m < 12; m++) {
    const count = 10 + (m % 5) * 2;
    for (let i = 0; i < count; i++) {
      const day = 1 + ((i * 5 + m * 3) % 27);
      const nights = 1 + ((i + m) % 6);
      const arrival = new Date(2026, m, day, 11, 0, 0);
      const departure = new Date(2026, m, day + nights, 11, 0, 0);
      const lead = leads[(i + m) % leads.length];
      let created = new Date(arrival.getTime() - lead * 86400000);
      if (created < open) created = new Date(open.getTime());
      if (created > now) continue; // not booked yet — stays out of the books
      // Draw customers from a bounded pool so some repeat (for loyalty analysis).
      const custNo = ((m * 7 + i * 5) % 45) + 1;
      // Sprinkle transport + late-checkout + early-checkin products so the
      // monthly-view car / clock / bird icons are demo-visible.
      const transportMode = (i + m) % 4; // 0: ida, 1: vuelta, 2: both, 3: none
      const products = [
        transportMode === 0 || transportMode === 2 ? 'Transporte ida' : '',
        transportMode === 1 || transportMode === 2 ? 'Transporte vuelta' : '',
        (i + m) % 3 === 0 ? 'Salida tardía de tu perro' : '',
        (i + m) % 5 === 0 ? 'Llegada temprana de tu perro' : '',
      ].filter(Boolean).join(', ');
      out.push({
        number: `BR-${n++}`,
        customer: `Demo Cliente ${String(custNo).padStart(2, '0')}`,
        status: arrival < now ? 'Checked out' : 'Confirmed',
        arrival, departure, created,
        spaceNumber: String((i % 42) + 1),
        spaceCategory: 'Estándar',
        products,
        nights,
        personCount: 1,
        totalAmount: 250 + nights * 32 + (i % 4) * 28,
      });
    }
  }
  // Single-day daycare rows whose rate bundles transport (no product lines) —
  // makes the monthly-view car icon visible for the "Con Transporte" case.
  for (let d = 0; d < 3; d++) {
    const day = Math.min(28, now.getDate() + d);
    const arrival = new Date(now.getFullYear(), now.getMonth(), day, 9, 0, 0);
    const departure = new Date(now.getFullYear(), now.getMonth(), day, 18, 0, 0);
    out.push({
      number: `BR-DC-${d + 1}`,
      customer: `Guardería Demo ${d + 1}`,
      status: 'Confirmed',
      arrival, departure, created: new Date(now.getTime()),
      spaceNumber: '',
      spaceCategory: 'Guardería',
      products: '',
      rateName: 'Día de Guardería - Con Transporte',
      nights: 0,
      personCount: 1,
      totalAmount: 32,
    });
  }
  return out;
}

// Sample Search Console payload (matches search-console.gs output) for demoing
// the SEO section's real-data view.
const DEMO_SEO = {
  ok: true,
  site: 'sc-domain:doggoshotel.com',
  range: { start: '2026-05-07', end: '2026-06-01' },
  summary: { clicks: 1820, impressions: 34200, ctr: 0.0532, position: 6.4 },
  previous: { clicks: 1610, impressions: 31050, ctr: 0.0519, position: 7.1 },
  byMonth: [
    { month: '2026-01', clicks: 920, impressions: 19800 },
    { month: '2026-02', clicks: 1080, impressions: 22400 },
    { month: '2026-03', clicks: 1240, impressions: 25100 },
    { month: '2026-04', clicks: 1390, impressions: 28600 },
    { month: '2026-05', clicks: 1610, impressions: 31050 },
    { month: '2026-06', clicks: 1820, impressions: 34200 },
  ],
  queries: [
    { query: 'guardería canina ullastrell', clicks: 210, impressions: 980, ctr: 0.214, position: 1.4 },
    { query: 'guardería para perros terrassa', clicks: 180, impressions: 2600, ctr: 0.069, position: 3.2 },
    { query: 'dog daycare barcelona', clicks: 160, impressions: 4100, ctr: 0.039, position: 8.7 },
    { query: 'hotel para perros terrassa', clicks: 140, impressions: 2200, ctr: 0.063, position: 4.1 },
    { query: 'residencia canina vallès', clicks: 95, impressions: 1500, ctr: 0.063, position: 5.0 },
    { query: 'dog boarding barcelona', clicks: 88, impressions: 5200, ctr: 0.017, position: 12.3 },
    { query: 'guardería perros sabadell', clicks: 72, impressions: 1300, ctr: 0.055, position: 6.2 },
    { query: 'doggos hotel', clicks: 64, impressions: 210, ctr: 0.305, position: 1.1 },
  ],
  updatedAt: new Date().toISOString(),
};

/* ----------------------- brand SVG motifs ----------------------- */

const PeakTL = ({ height = 70 }) => (
  <svg viewBox="0 0 320 90" preserveAspectRatio="none"
       style={{ position: 'absolute', top: 0, left: 0, width: 280, height, zIndex: 2, pointerEvents: 'none' }}>
    <path d="M0,0 L0,50 Q55,42 95,25 Q130,8 165,22 L195,10 L235,20 L275,6 L320,14 L320,0 Z" fill={C.ink}/>
  </svg>
);
const PeakTR = ({ height = 70 }) => (
  <svg viewBox="0 0 320 90" preserveAspectRatio="none"
       style={{ position: 'absolute', top: 0, right: 0, width: 280, height, zIndex: 2, pointerEvents: 'none', transform: 'scaleX(-1)' }}>
    <path d="M0,0 L0,50 Q55,42 95,25 Q130,8 165,22 L195,10 L235,20 L275,6 L320,14 L320,0 Z" fill={C.ink}/>
  </svg>
);
const Range = ({ fill = C.ink, height = 80 }) => (
  <svg viewBox="0 0 1600 170" preserveAspectRatio="none"
       style={{ position: 'absolute', bottom: -1, left: 0, width: '100%', height, zIndex: 2, pointerEvents: 'none', display: 'block' }}>
    <path d="M0,170 L0,105 Q80,92 150,75 T300,38 Q380,18 455,38 T605,92 Q680,118 755,92 T910,42 Q990,20 1065,42 T1215,92 Q1290,118 1365,92 T1520,42 L1600,60 L1600,170 Z" fill={fill}/>
  </svg>
);
const MountainMark = ({ size = 28, color = C.ink }) => (
  <svg viewBox="0 0 979.5 728.24" width={size} height={size * (728.24 / 979.5)} aria-hidden="true">
    <g fill={color}>
      <polygon points="851.9 89.33 863.22 0 810.37 0 825.1 89.33 851.9 89.33"/>
      <polygon points="811.61 95.06 756.45 23.89 719.08 61.26 792.66 114.02 811.61 95.06"/>
      <polygon points="787.18 127.6 697.85 116.28 697.85 169.13 787.18 154.4 787.18 127.6"/>
      <polygon points="721.74 223.04 759.11 260.42 811.86 186.83 792.91 167.88 721.74 223.04"/>
      <polygon points="825.45 192.32 814.12 281.65 866.98 281.65 852.25 192.32 825.45 192.32"/>
      <polygon points="865.73 186.59 920.89 257.76 958.27 220.39 884.68 167.63 865.73 186.59"/>
      <polygon points="890.16 127.25 890.16 154.05 979.5 165.38 979.5 112.52 890.16 127.25"/>
      <polygon points="955.61 58.61 918.24 21.23 865.48 94.82 884.43 113.77 955.61 58.61"/>
      <path d="M751.65,686.27a14.62,14.62,0,0,1-12.35-6.79L714.23,640a68,68,0,0,0-57.41-31.55H542.47A67,67,0,0,1,482.29,571l-22.06-52.32,124.7-309.19c2-4.89,7-10.1,12.59-10.16,5.39-.06,10.44,5.22,12.9,10.16L727.76,470.57l9.77,20.18a592.33,592.33,0,0,1,25.82,62l35.91,89.83h72.18s-58.36-92.67-92.65-162.16L669.06,239.18c-10.71-21.81-21.33-43.67-32.47-65.26a40.82,40.82,0,0,0-31.35-22.08c-23.27,0-35.37,9-42.12,22.08L438.71,467.59,313.3,173.92A40.79,40.79,0,0,0,282,151.84c-23.26,0-35.36,9-42.11,22.08L63.6,548.59C40.63,593.12,0,651.08,0,651.08H92.53s-4.73-47.36,54-180.51L261.65,209.46a16.49,16.49,0,0,1,4.18-5.34,8.34,8.34,0,0,1,10.72,0,16.62,16.62,0,0,1,4.18,5.34l164.39,393.1a84.9,84.9,0,0,0,76.4,47.87H644.94a37,37,0,0,1,31.75,18l19.84,33.12a54.9,54.9,0,0,0,47.1,26.69h178l-24.4-42.08Z"/>
    </g>
  </svg>
);
const Wordmark = ({ size = 28, color = C.ink }) => (
  <span className="display" style={{ fontSize: size, lineHeight: 1, color, letterSpacing: '0.005em' }}>doggos</span>
);

/* ============================================================
   MAIN
   ============================================================ */

const STORAGE_KEYS = {
  config: 'doggos_sources_config',
  meta: 'doggos_meta',
  cache: 'doggos_cache',
};

const DEFAULT_CONFIG = {
  hubspotUrl: '',
  hubspotKey: '',
  calendlyUrl: '',
  calendlyKey: '',
  bridgeUrl: '',
  bridgeKey: '',
  seoUrl: '',
  seoKey: '',
};

const BRIDGE_VALID_STATUS = new Set(['Checked out', 'Checked in', 'Confirmed', 'Started', 'Processed']);

function parseBridgeDate(v) {
  if (v == null || v === '') return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

function parseBridgeAmount(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  const s = String(v).replace(/[€\s]/g, '').replace(/,/g, '.');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

// Parse a day-first date(-time): "DD-MM-YYYY", "D/M/YY", optionally with a
// "HH:MM" / "HH:MM:SS" time. The Mews export's Created column is day-first, which
// new Date() misreads, so we parse the parts explicitly and fall back to native
// parsing only for ISO-style strings / Date objects.
function parseDMYDateTime(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  const s = String(v).trim();
  const m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const [, d, mo, yRaw, hh, mm, ss] = m;
    const y = yRaw.length === 2 ? 2000 + Number(yRaw) : Number(yRaw);
    const date = new Date(y, Number(mo) - 1, Number(d), Number(hh || 0), Number(mm || 0), Number(ss || 0));
    return isNaN(date.getTime()) ? null : date;
  }
  const d2 = new Date(s);
  return isNaN(d2.getTime()) ? null : d2;
}

// The Mews "vista mensual" export carries a reservation-created timestamp in
// column M, header "Created" (day-first date + time). We pin that header, then
// fall back to a name match / column position so a renamed export still works.
function parseBridgeCreated(row) {
  const keys = Object.keys(row);
  let key = keys.includes('Created')
    ? 'Created'
    : keys.find((k) => /creat|reserv|booked|creaci|alta/i.test(k));
  if (!key && keys.length > 12) key = keys[12];
  return key ? parseDMYDateTime(row[key]) : null;
}

// The Mews "vista mensual" export is the single source of truth. Each row is
// mapped to a superset shape that serves BOTH the monthly/management views
// (number, customer, status, created, nights, totalAmount, …) AND the
// operational views + HubSpot merge (id, guest, email, phone, address, …).
function parseBridgeRow(row) {
  const number = row.Number != null && row.Number !== '' ? String(row.Number) : '';
  const guest = `${row['First name'] || ''} ${row['Last name'] || ''}`.trim() || row['Group name'] || '';
  const arrival = parseBridgeDate(row.Arrival);
  const departure = parseBridgeDate(row.Departure);
  const created = parseBridgeCreated(row);
  const amount = parseBridgeAmount(row['Total amount']);
  const spaceCategory = row['Space category'] || '';
  return {
    source: 'mews',
    // --- monthly / management shape ---
    number,
    customer: guest,
    status: row.Status || '',
    arrival,
    departure,
    created,
    spaceNumber: row['Space number'] != null ? String(row['Space number']) : '',
    spaceCategory,
    nights: Number(row['Count (days)']) || 0,
    personCount: Number(row['Person count']) || 1,
    totalAmount: amount,
    // --- operational shape (feeds merged + HubSpot email join) ---
    id: number || `br-${guest}-${arrival ? arrival.getTime() : Math.random()}`,
    confirmation: number,
    guest,
    email: normEmail(row.Email),
    phone: row.Telephone != null ? String(row.Telephone) : '',
    address: row.Address || '',
    spaceType: spaceCategory,
    rateName: row.Rate || pickRateName(row),
    rate: parseBridgeAmount(row['Average rate (daily)']) || parseBridgeAmount(row['Average rate (nightly)']),
    amount,
    products: row.Products || '',
    notes: '',
    origin: row.Origin || '',
    receivedAt: created,
  };
}

/* ----------------------- Calendly parsing + classification ----------------------- */

const CALENDLY_KINDS = {
  visit: { label: 'Visita',  pastilla: 'pastilla',         priority: 0 },
  call:  { label: 'Llamada', pastilla: 'pastilla celeste', priority: 1 },
  other: { label: 'Cita',    pastilla: 'pastilla lila',    priority: 2 },
};

function classifyCalendly(eventName, eventType) {
  const s = `${eventName || ''} ${eventType || ''}`.toLowerCase();
  if (/visit|tour|instalac|recorrid/.test(s)) return 'visit';
  if (/llam|call|consult|descubr|onboard|kickoff/.test(s)) return 'call';
  return 'other';
}

function parseCalendlyRow(row, idx) {
  const eventName = row.event_name || row.event_type || '';
  const kind = classifyCalendly(eventName, row.event_type);
  return {
    source: 'calendly',
    id: row.calendly_uuid || `cal-${idx}`,
    eventType: row.event_type || '',
    eventName,
    host: row.host || '',
    time: parseDate(row.event_time_raw),
    location: sanitizeText(row.location),
    meetingUrl: sanitizeText(row.meeting_url),
    invitee: row.invitee_name || '',
    email: normEmail(row.invitee_email),
    customQuestions: row.custom_questions || '',
    kind,
    receivedAt: parseDate(row.received_at),
  };
}

/* ----------------------- routing + layout ----------------------- */

const SIDEBAR_COLLAPSED_KEY = 'doggos_sidebar_collapsed';

function getRoute() {
  if (typeof window === 'undefined') return '#/dashboard';
  const h = window.location.hash;
  if (h === '#admin') return '#admin';
  if (!h || h === '#' || h === '#/') return '#/dashboard';
  return h;
}

function navigate(hash) {
  if (typeof window !== 'undefined') window.location.hash = hash;
}

// Deep-link support for the Clientes ficha: #/clients/<hubspotId>.
function clientFocusFromRoute(route) {
  const prefix = '#/clients/';
  return route.startsWith(prefix) ? decodeURIComponent(route.slice(prefix.length)) : null;
}

function isNavActive(route, hash) {
  if (route === hash) return true;
  if (hash === '#/clients' && route.startsWith('#/clients/')) return true;
  return false;
}

function useRoute() {
  const [route, setRoute] = useState(getRoute);
  useEffect(() => {
    const onChange = () => setRoute(getRoute());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

const MOBILE_BREAKPOINT = 720;

function useIsMobile(breakpoint = MOBILE_BREAKPOINT) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < breakpoint : false);
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < breakpoint);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [breakpoint]);
  return isMobile;
}

function getInitialSidebarCollapsed() {
  if (typeof window === 'undefined') return false;
  try {
    const stored = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    if (stored !== null) return stored === 'true';
  } catch {}
  return window.innerWidth < 1100;
}

const NAV_ICON = {
  dashboard: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="2.5" y="2.5" width="6" height="6" /><rect x="11.5" y="2.5" width="6" height="6" />
      <rect x="2.5" y="11.5" width="6" height="6" /><rect x="11.5" y="11.5" width="6" height="6" />
    </svg>
  ),
  arrivals: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M2 10 L12 10 M9 7 L12 10 L9 13" /><rect x="14" y="3" width="4" height="14" />
    </svg>
  ),
  departures: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="2" y="3" width="4" height="14" /><path d="M8 10 L18 10 M15 7 L18 10 L15 13" />
    </svg>
  ),
  clients: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="10" cy="6.5" r="3" /><path d="M3.5 17.5 C3.5 13.5 6.5 11.5 10 11.5 C13.5 11.5 16.5 13.5 16.5 17.5" />
    </svg>
  ),
  transports: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="1.5" y="6" width="13" height="7.5" /><path d="M14.5 8 L18.5 8 L18.5 13.5 L14.5 13.5" />
      <circle cx="6" cy="15" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="14" cy="15" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  ),
  grooming: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <circle cx="5.5" cy="5.5" r="2.5" />
      <circle cx="5.5" cy="14.5" r="2.5" />
      <path d="M7.5 7.5 L17.5 17.5 M7.5 12.5 L17.5 2.5" />
    </svg>
  ),
  inhouse: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M3 17 L3 9 L10 3 L17 9 L17 17 Z" />
      <path d="M8 17 L8 12 L12 12 L12 17" />
    </svg>
  ),
  guarderia: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" stroke="none">
      <circle cx="5.5" cy="6.5" r="1.7" /><circle cx="9.5" cy="4.8" r="1.8" />
      <circle cx="13.8" cy="6.5" r="1.7" />
      <path d="M9.7 9 C6.6 9 4.5 11.2 4.5 13.6 C4.5 15.6 6.6 16.6 9.7 16.6 C12.8 16.6 14.9 15.6 14.9 13.6 C14.9 11.2 12.8 9 9.7 9 Z" />
    </svg>
  ),
  monthly: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <rect x="2.5" y="4.5" width="15" height="13" rx="1" />
      <path d="M2.5 8.5 L17.5 8.5" />
      <path d="M6.5 2.5 L6.5 5.5 M13.5 2.5 L13.5 5.5" />
    </svg>
  ),
  rooms: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <rect x="2.5" y="2.5" width="6.5" height="15" rx="1" /><rect x="11" y="2.5" width="6.5" height="15" rx="1" />
      <circle cx="7" cy="10" r="0.9" fill="currentColor" stroke="none" /><circle cx="13" cy="10" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  ),
  schedule: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <circle cx="7" cy="6" r="2.5" />
      <path d="M2.5 16.5 C2.5 12.8 4.5 11 7 11 C8.3 11 9.4 11.4 10.2 12.2" />
      <circle cx="14.5" cy="14" r="3.5" />
      <path d="M14.5 12.3 L14.5 14 L15.8 14.9" />
    </svg>
  ),
  chevronLeft: (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 3 L4 8 L10 13" /></svg>
  ),
  chevronRight: (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 3 L12 8 L6 13" /></svg>
  ),
};

const NAV_ITEMS = [
  { hash: '#/dashboard',       label: 'Dashboard',    icon: NAV_ICON.dashboard },
  { hash: '#/arrivals/today',  label: 'Llegadas hoy', icon: NAV_ICON.arrivals },
  { hash: '#/departures/today',label: 'Salidas hoy',  icon: NAV_ICON.departures },
  { hash: '#/inhouse',         label: 'In-House',     icon: NAV_ICON.inhouse },
  { hash: '#/habitaciones',    label: 'Habitaciones', icon: NAV_ICON.rooms },
  { hash: '#/mensual',         label: 'Vista mensual',icon: NAV_ICON.monthly },
  { hash: '#/clients',         label: 'Clientes',     icon: NAV_ICON.clients },
  { hash: '#/transports',      label: 'Transportes',  icon: NAV_ICON.transports },
  { hash: '#/guarderia',       label: 'Guardería/Prueba', icon: NAV_ICON.guarderia },
  { hash: '#/grooming',        label: 'Peluquería',   icon: NAV_ICON.grooming },
  { hash: '#/horario',         label: 'Horario equipo', icon: NAV_ICON.schedule },
];

// Ops | PMS switch, top of the sidebar. Ops returns to the dashboard; PMS opens
// the reservations system (its own login, served by /api/pms/*).
const LAST_OPS_ROUTE_KEY = 'doggos_last_ops_route';

function rememberOpsRoute(route) {
  try { if (!isPmsRoute(route)) sessionStorage.setItem(LAST_OPS_ROUTE_KEY, route); } catch {}
}

function lastOpsRoute() {
  try { return sessionStorage.getItem(LAST_OPS_ROUTE_KEY) || '#/dashboard'; } catch { return '#/dashboard'; }
}

function ModeToggle({ route, collapsed, onSwitch }) {
  const pms = isPmsRoute(route);
  const go = (toPms) => {
    if (toPms === pms) return;
    navigate(toPms ? PMS_HOME : lastOpsRoute());
    onSwitch?.();
  };
  if (collapsed) {
    return (
      <button
        onClick={() => go(!pms)}
        title={pms ? 'Cambiar a Ops' : 'Cambiar a PMS'}
        aria-label={pms ? 'Cambiar a Ops' : 'Cambiar a PMS'}
        style={{
          margin: '10px auto 0', width: 44, padding: '6px 0', borderRadius: 8,
          background: C.amarillo, color: C.ink, border: 'none', cursor: 'pointer',
          fontFamily: 'inherit', fontSize: 10, fontWeight: 700, letterSpacing: '0.12em',
        }}
      >
        {pms ? 'PMS' : 'OPS'}
      </button>
    );
  }
  const seg = (active) => ({
    flex: 1, padding: '7px 0', borderRadius: 999, border: 'none', cursor: active ? 'default' : 'pointer',
    background: active ? C.amarillo : 'transparent', color: active ? C.ink : C.cream,
    fontFamily: 'inherit', fontSize: 12, fontWeight: 700, letterSpacing: '0.12em',
  });
  return (
    <div role="tablist" aria-label="Modo" style={{
      display: 'flex', gap: 4, margin: '12px 12px 0', padding: 3, borderRadius: 999,
      border: '1px solid rgba(234, 232, 221, 0.3)',
    }}>
      <button role="tab" aria-selected={!pms} onClick={() => go(false)} style={seg(!pms)}>OPS</button>
      <button role="tab" aria-selected={pms} onClick={() => go(true)} style={seg(pms)}>PMS</button>
    </div>
  );
}

function Sidebar({ route, collapsed, onToggle, isManagement, onLogout }) {
  const W = collapsed ? 64 : 220;
  const pms = isPmsRoute(route);
  const items = pms ? PMS_NAV : NAV_ITEMS;
  const isActive = pms ? isPmsNavActive : isNavActive;
  return (
    <aside style={{
      position: 'fixed', left: 0, top: 0, bottom: 0,
      width: W, background: C.ink, color: C.cream,
      display: 'flex', flexDirection: 'column',
      transition: 'width 200ms ease',
      zIndex: 50, overflow: 'hidden',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center',
        justifyContent: collapsed ? 'center' : 'space-between',
        padding: collapsed ? '20px 0' : '20px 14px 20px 20px',
        borderBottom: '1px solid rgba(234, 232, 221, 0.15)',
        minHeight: 60,
      }}>
        {!collapsed && (
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span className="display" style={{ fontSize: 22, color: C.cream, lineHeight: 1 }}>doggos</span>
            {isManagement && (
              <span
                className="eyebrow"
                style={{ background: C.amarillo, color: C.ink, fontSize: 9, padding: '2px 6px', borderRadius: 4, letterSpacing: '0.2em' }}
              >
                MGMT
              </span>
            )}
          </span>
        )}
        <button
          onClick={onToggle}
          aria-label={collapsed ? 'Expandir menú' : 'Colapsar menú'}
          style={{
            background: 'transparent', border: 'none', color: C.cream,
            cursor: 'pointer', padding: 6, borderRadius: 4,
            display: 'flex', alignItems: 'center',
          }}
        >
          {collapsed ? NAV_ICON.chevronRight : NAV_ICON.chevronLeft}
        </button>
      </div>
      {!isManagement && <ModeToggle route={route} collapsed={collapsed} />}
      <nav style={{ display: 'flex', flexDirection: 'column', padding: '12px 8px', gap: 4, flex: 1, overflow: 'auto' }}>
        {items.map((item) => {
          const active = isActive(route, item.hash);
          return (
            <button
              key={item.hash}
              onClick={() => navigate(item.hash)}
              title={collapsed ? item.label : undefined}
              style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: collapsed ? '12px 0' : '10px 12px',
                justifyContent: collapsed ? 'center' : 'flex-start',
                background: active ? C.amarillo : 'transparent',
                color: active ? C.ink : C.cream,
                border: 'none', borderRadius: 8,
                cursor: 'pointer', fontSize: 14, fontWeight: 500,
                whiteSpace: 'nowrap', overflow: 'hidden',
                fontFamily: 'inherit', textAlign: 'left', width: '100%',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', flex: 'none' }}>{item.icon}</span>
              {!collapsed && <span>{item.label}</span>}
            </button>
          );
        })}

        {!isManagement && !pms && (
          <>
            <div style={{ flex: 1 }} />
            <button
              onClick={() => navigate('#/management')}
              title={collapsed ? 'Management' : undefined}
              style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: collapsed ? '12px 0' : '10px 12px',
                justifyContent: collapsed ? 'center' : 'flex-start',
                background: 'transparent', color: C.cream, opacity: 0.65,
                border: '1px dashed rgba(234, 232, 221, 0.25)',
                borderRadius: 8,
                cursor: 'pointer', fontSize: 13, fontWeight: 600,
                whiteSpace: 'nowrap', overflow: 'hidden',
                fontFamily: 'inherit', textAlign: 'left', width: '100%',
                marginTop: 4,
              }}
              onMouseEnter={(e) => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.borderColor = C.amarillo; e.currentTarget.style.color = C.amarillo; }}
              onMouseLeave={(e) => { e.currentTarget.style.opacity = '0.65'; e.currentTarget.style.borderColor = 'rgba(234, 232, 221, 0.25)'; e.currentTarget.style.color = C.cream; }}
            >
              <span style={{ display: 'flex', alignItems: 'center', flex: 'none' }}>
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
                  <rect x="4" y="9" width="12" height="8" rx="1" />
                  <path d="M7 9 V6 C7 4.5 8 3 10 3 C12 3 13 4.5 13 6 V9" />
                </svg>
              </span>
              {!collapsed && <span>Management</span>}
            </button>
          </>
        )}

        {isManagement && (
          <>
            {!collapsed && (
              <div className="eyebrow eyebrow-sm" style={{ color: C.amarillo, opacity: 0.85, marginTop: 16, padding: '6px 12px', fontSize: 9, letterSpacing: '0.2em' }}>
                MANAGEMENT
              </div>
            )}
            {collapsed && <div style={{ height: 1, background: 'rgba(234, 232, 221, 0.15)', margin: '12px 8px' }} />}
            {MGMT_NAV.map((item) => {
              const active = route === item.hash || (item.hash === '#/management' && route.startsWith('#/management') && !MGMT_NAV.slice(1).some(o => route === o.hash));
              return (
                <button
                  key={item.hash}
                  onClick={() => navigate(item.hash)}
                  title={collapsed ? item.label : undefined}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: collapsed ? '12px 0' : '10px 12px',
                    justifyContent: collapsed ? 'center' : 'flex-start',
                    background: active ? C.amarillo : 'transparent',
                    color: active ? C.ink : C.cream,
                    border: 'none', borderRadius: 8,
                    cursor: 'pointer', fontSize: 13, fontWeight: 500,
                    whiteSpace: 'nowrap', overflow: 'hidden',
                    fontFamily: 'inherit', textAlign: 'left', width: '100%',
                  }}
                >
                  <span style={{ width: 6, height: 6, background: active ? C.ink : C.amarillo, borderRadius: 999, flex: 'none' }} />
                  {!collapsed && <span>{item.label}</span>}
                </button>
              );
            })}
          </>
        )}
      </nav>

      {isManagement && (
        <div style={{ padding: collapsed ? '8px' : '12px 8px', borderTop: '1px solid rgba(234, 232, 221, 0.15)' }}>
          <button
            onClick={onLogout}
            title={collapsed ? 'Salir de Management' : undefined}
            style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: collapsed ? '10px 0' : '10px 12px',
              justifyContent: collapsed ? 'center' : 'flex-start',
              background: 'transparent',
              color: C.cream, opacity: 0.7,
              border: '1px solid rgba(234, 232, 221, 0.25)',
              borderRadius: 8,
              cursor: 'pointer', fontSize: 12, fontWeight: 700,
              letterSpacing: '0.12em', textTransform: 'uppercase',
              fontFamily: 'inherit', width: '100%',
            }}
          >
            <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M12 4 L4 4 L4 16 L12 16" />
              <path d="M9 10 L17 10 M14 7 L17 10 L14 13" />
            </svg>
            {!collapsed && <span>Salir</span>}
          </button>
        </div>
      )}
    </aside>
  );
}

const MOBILE_TOPBAR_H = 56;

function MobileTopBar({ onMenu, isManagement }) {
  return (
    <header style={{
      position: 'fixed', top: 0, left: 0, right: 0, height: MOBILE_TOPBAR_H,
      background: C.ink, color: C.cream, zIndex: 60,
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '0 8px 0 16px',
    }}>
      <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span className="display" style={{ fontSize: 24, color: C.cream, lineHeight: 1 }}>doggos</span>
        {isManagement && (
          <span className="eyebrow" style={{ background: C.amarillo, color: C.ink, fontSize: 9, padding: '2px 6px', borderRadius: 4, letterSpacing: '0.2em' }}>MGMT</span>
        )}
      </span>
      <button onClick={onMenu} aria-label="Abrir menú" style={{
        background: 'transparent', border: 'none', color: C.cream, cursor: 'pointer',
        padding: 10, display: 'flex', alignItems: 'center',
      }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
      </button>
    </header>
  );
}

function MobileDrawer({ open, onClose, route, isManagement, onLogout }) {
  const go = (hash) => { navigate(hash); onClose(); };
  const pms = isPmsRoute(route);
  const items = pms ? PMS_NAV : NAV_ITEMS;
  const isActive = pms ? isPmsNavActive : isNavActive;
  const itemStyle = (active) => ({
    display: 'flex', alignItems: 'center', gap: 14, padding: '14px 14px',
    background: active ? C.amarillo : 'transparent', color: active ? C.ink : C.cream,
    border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 16, fontWeight: 500,
    fontFamily: 'inherit', textAlign: 'left', width: '100%',
  });
  return (
    <>
      <div onClick={onClose} style={{
        position: 'fixed', inset: 0, background: 'rgba(33, 57, 44, 0.5)', zIndex: 70,
        opacity: open ? 1 : 0, pointerEvents: open ? 'auto' : 'none', transition: 'opacity 200ms ease',
      }} />
      <aside style={{
        position: 'fixed', top: 0, bottom: 0, left: 0, width: '80%', maxWidth: 300,
        background: C.ink, color: C.cream, zIndex: 71,
        transform: open ? 'translateX(0)' : 'translateX(-100%)',
        transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
        display: 'flex', flexDirection: 'column', overflow: 'auto',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px', borderBottom: '1px solid rgba(234, 232, 221, 0.15)' }}>
          <span className="display" style={{ fontSize: 26, color: C.cream, lineHeight: 1 }}>doggos</span>
          <button onClick={onClose} aria-label="Cerrar menú" style={{ background: 'transparent', border: 'none', color: C.cream, cursor: 'pointer', padding: 6, display: 'flex' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        {!isManagement && <ModeToggle route={route} collapsed={false} onSwitch={onClose} />}
        <nav style={{ display: 'flex', flexDirection: 'column', padding: '12px 10px', gap: 4, flex: 1 }}>
          {items.map((item) => (
            <button key={item.hash} onClick={() => go(item.hash)} style={itemStyle(isActive(route, item.hash))}>
              <span style={{ display: 'flex', flex: 'none' }}>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}

          {!isManagement && !pms && (
            <button onClick={() => go('#/management')} style={{
              ...itemStyle(false), opacity: 0.7,
              border: '1px dashed rgba(234, 232, 221, 0.25)', marginTop: 8, fontSize: 14,
            }}>
              <span style={{ display: 'flex', flex: 'none' }}>
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
                  <rect x="4" y="9" width="12" height="8" rx="1" /><path d="M7 9 V6 C7 4.5 8 3 10 3 C12 3 13 4.5 13 6 V9" />
                </svg>
              </span>
              <span>Management</span>
            </button>
          )}

          {isManagement && (
            <>
              <div className="eyebrow eyebrow-sm" style={{ color: C.amarillo, opacity: 0.85, marginTop: 16, padding: '6px 12px', fontSize: 9, letterSpacing: '0.2em' }}>MANAGEMENT</div>
              {MGMT_NAV.map((item) => {
                const active = route === item.hash || (item.hash === '#/management' && route.startsWith('#/management') && !MGMT_NAV.slice(1).some((o) => route === o.hash));
                return (
                  <button key={item.hash} onClick={() => go(item.hash)} style={itemStyle(active)}>
                    <span style={{ width: 6, height: 6, background: active ? C.ink : C.amarillo, borderRadius: 999, flex: 'none' }} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </>
          )}
        </nav>

        {isManagement && (
          <div style={{ padding: '12px 10px', borderTop: '1px solid rgba(234, 232, 221, 0.15)' }}>
            <button onClick={() => { onLogout(); onClose(); }} style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px',
              background: 'transparent', color: C.cream, opacity: 0.8,
              border: '1px solid rgba(234, 232, 221, 0.25)', borderRadius: 10,
              cursor: 'pointer', fontSize: 12, fontWeight: 700, letterSpacing: '0.12em',
              textTransform: 'uppercase', fontFamily: 'inherit', width: '100%',
            }}>
              <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 4 L4 4 L4 16 L12 16" /><path d="M9 10 L17 10 M14 7 L17 10 L14 13" /></svg>
              <span>Salir</span>
            </button>
          </div>
        )}
      </aside>
    </>
  );
}

function PageHeader({ title, subtitle }) {
  const isMobile = useIsMobile();
  return (
    <header style={{ padding: isMobile ? '20px 16px 12px' : '32px 32px 16px' }}>
      <h1 className="display" style={{ fontSize: isMobile ? 28 : 36, color: C.ink, margin: 0, lineHeight: 1 }}>{title}</h1>
      {subtitle && (
        <div className="eyebrow eyebrow-sm" style={{ color: C.ink, opacity: 0.6, marginTop: 6 }}>{subtitle}</div>
      )}
    </header>
  );
}

function ComingSoon({ note }) {
  return (
    <div style={{ margin: '0 32px', padding: 24, borderRadius: 12, background: 'rgba(33, 57, 44, 0.06)', color: C.ink, fontSize: 14 }}>
      Vista en construcción. {note}
    </div>
  );
}

/* ----------------------- detail card (arrivals/departures/in-house) ----------------------- */

const WEEKDAY_ES = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTH_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function fmtDateTime(d) {
  if (!d) return '—';
  const wd = WEEKDAY_ES[d.getDay()];
  const day = d.getDate();
  const mo = MONTH_ES[d.getMonth()];
  const yr = d.getFullYear();
  const hh = pad2(d.getHours());
  const mm = pad2(d.getMinutes());
  return `${wd} ${day} ${mo} ${yr}, ${hh}:${mm}`;
}

function splitProducts(productsStr) {
  const items = String(productsStr || '')
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const transports = items.filter((s) => /^transporte/i.test(s));
  const other = items.filter((s) => !/^transporte/i.test(s));
  return { transports, other };
}

const CONFIDENCE_LABEL = { high: 'alto', medium: 'medio', low: 'bajo', none: 'sin match' };
const CONFIDENCE_COLOR = { high: C.ocre, medium: C.celeste, low: C.lila, none: C.brick };

function MetaCell({ label, value }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div className="eyebrow eyebrow-sm" style={{ color: C.ink, opacity: 0.55, marginBottom: 2 }}>{label}</div>
      <div style={{ color: C.ink, fontWeight: 600, fontSize: 14, lineHeight: 1.3 }}>{value || '—'}</div>
    </div>
  );
}

function ProductPill({ label, on }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center',
      padding: '4px 10px', borderRadius: 999,
      background: on ? 'rgba(120, 217, 216, 0.25)' : 'rgba(33, 57, 44, 0.06)',
      color: on ? C.ink : 'rgba(33, 57, 44, 0.5)',
      border: `1px solid ${on ? C.celeste : 'rgba(33, 57, 44, 0.15)'}`,
      fontSize: 12, fontWeight: 600,
    }}>
      {label}: {on ? 'Sí' : 'No'}
    </span>
  );
}

function ReservationDetailCard({ r }) {
  const { transports, other } = splitProducts(r.products);
  const hasTransport = transports.length > 0;
  const hasOtherProducts = other.length > 0;
  const hasNotes = !!(r.notes && r.notes.trim());
  const hasHubspot = !!r._hasHubspot;
  const confidence = r._matchConfidence || 'none';
  const profileMeta = [
    r.breed && ['Raza', r.breed],
    r.size && ['Tamaño', r.size],
    r.sex && ['Sexo', r.sex],
    r.age && ['Edad', r.age],
    r.weight && ['Peso (kg)', r.weight],
  ].filter(Boolean);
  const foodLines = [
    r.foodType && ['Tipo', r.foodType],
    r.foodBrand && ['Marca', r.foodBrand],
    r.foodAmount && ['Cantidad diaria', r.foodAmount + (/\bg\b|gram/i.test(r.foodAmount) ? '' : ' g')],
    r.foodFrequency && ['Frecuencia', r.foodFrequency],
    r.foodSchedule && ['Horario', r.foodSchedule],
    r.treats && ['Premios', r.treats],
  ].filter(Boolean);
  const allergiesText = r.allergies?.length > 0 ? r.allergies.join(', ') : 'Ninguna';
  const conditionsText = r.pathologies?.length > 0 ? r.pathologies.join(', ') : 'Ninguna';
  const neuteredText = r.sterilized === true ? 'Sí' : r.sterilized === false ? 'No' : '—';
  const vetParts = [
    r.vetClinic && ['Vet', r.vetClinic],
    r.vetPhone && ['Tel.', r.vetPhone],
    r.emergency1 && ['Emergencia 1', r.emergency1],
    r.emergency2 && ['Emergencia 2', r.emergency2],
  ].filter(Boolean);

  return (
    <article style={{
      background: C.cream, color: C.ink,
      border: `1px solid rgba(33, 57, 44, 0.15)`,
      borderRadius: 14, padding: 22, marginBottom: 16,
    }}>
      {/* Title row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 12 }}>
        <h2 className="display" style={{ fontSize: 30, lineHeight: 1, margin: 0, letterSpacing: '0.02em' }}>
          {(r.pet || r.guest || '—').toUpperCase()}
        </h2>
        <div style={{ fontSize: 14, opacity: 0.75 }}>
          <span style={{ opacity: 0.6 }}>Dueño:</span> <strong>{r.guest || '—'}</strong>
        </div>
      </div>

      {/* Meta cells */}
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
        gap: 16, marginTop: 14,
      }}>
        <MetaCell label="Entrada" value={fmtDateTime(r.arrival)} />
        <MetaCell label="Salida" value={fmtDateTime(r.departure)} />
        <MetaCell label="Habitación" value={r.spaceType} />
        <MetaCell label="Reserva nº" value={r.confirmation} />
      </div>

      {/* Pills */}
      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        {/d[ií]a\s*(de\s*)?guarder/i.test(`${r.rateName || ''} ${r.service || ''}`) && (
          <span style={{
            display: 'inline-flex', alignItems: 'center',
            padding: '4px 10px', borderRadius: 999,
            background: 'rgba(245, 245, 61, 0.4)',
            color: C.ink,
            border: `1px solid ${C.amarillo}`,
            fontSize: 12, fontWeight: 700, letterSpacing: '0.04em',
          }}>
            Guardería
          </span>
        )}
        {/d[ií]a\s*(de\s*)?guarder/i.test(`${r.rateName || ''} ${r.service || ''}`) && (
          <span style={{
            display: 'inline-flex', alignItems: 'center',
            padding: '4px 10px', borderRadius: 999,
            background: 'rgba(162, 58, 42, 0.12)',
            color: C.brick,
            border: `1px solid ${C.brick}`,
            fontSize: 12, fontWeight: 700, letterSpacing: '0.04em',
          }}>
            Prueba
          </span>
        )}
        <ProductPill label="Transporte" on={hasTransport} />
        <ProductPill label="Otros productos" on={hasOtherProducts} />
        {hasOtherProducts && (
          <span style={{ fontSize: 12, color: C.ink, opacity: 0.55 }}>
            ({other.join(', ')})
          </span>
        )}
      </div>

      {/* Booking notes (Mews) */}
      {hasNotes && (
        <div style={{
          marginTop: 14, padding: '10px 14px',
          background: 'rgba(245, 245, 61, 0.35)',
          borderLeft: `3px solid ${C.ink}`,
          borderRadius: 4, fontSize: 13.5, lineHeight: 1.4,
        }}>
          <strong>Notas de reserva (Mews):</strong> {r.notes}
        </div>
      )}

      {/* Dog profile (HubSpot) */}
      {hasHubspot ? (
        <div style={{
          marginTop: 14, padding: 16,
          background: 'rgba(120, 217, 216, 0.13)',
          border: '1px solid rgba(120, 217, 216, 0.5)',
          borderRadius: 10,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <strong style={{ fontSize: 15 }}>Ficha del perro</strong>
            <span style={{ fontSize: 11, color: CONFIDENCE_COLOR[confidence], fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              match HubSpot: {CONFIDENCE_LABEL[confidence]}
            </span>
          </div>

          {profileMeta.length > 0 && (
            <div style={{ fontSize: 13.5, marginBottom: 10 }}>
              {profileMeta.map(([k, v], i) => (
                <span key={k}>
                  {i > 0 && <span style={{ opacity: 0.4, margin: '0 6px' }}>·</span>}
                  <span style={{ opacity: 0.6 }}>{k}:</span> <strong>{v}</strong>
                </span>
              ))}
            </div>
          )}

          {foodLines.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <strong style={{ fontSize: 13.5 }}>Alimentación</strong>
              <ul style={{ margin: '4px 0 0 18px', padding: 0, fontSize: 13 }}>
                {foodLines.map(([k, v]) => (
                  <li key={k}><span style={{ opacity: 0.65 }}>{k}:</span> {v}</li>
                ))}
              </ul>
            </div>
          )}

          <div style={{
            marginTop: 12, padding: '8px 12px',
            background: 'rgba(162, 58, 42, 0.08)',
            border: '1px solid rgba(162, 58, 42, 0.3)',
            borderRadius: 6,
          }}>
            <div style={{ fontSize: 12, color: C.brick, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase' }}>Alergias</div>
            <div style={{ fontSize: 13.5 }}>{allergiesText}</div>
          </div>

          <div style={{ marginTop: 12 }}>
            <strong style={{ fontSize: 13.5 }}>A vigilar</strong>
            <ul style={{ margin: '4px 0 0 18px', padding: 0, fontSize: 13 }}>
              <li><span style={{ opacity: 0.65 }}>Patologías:</span> {conditionsText}</li>
              <li><span style={{ opacity: 0.65 }}>Esterilizado:</span> {neuteredText}</li>
              {r.medicalNotes && <li><span style={{ opacity: 0.65 }}>Notas médicas:</span> {r.medicalNotes}</li>}
              {r.prohibitedFoods && <li><span style={{ opacity: 0.65 }}>Alimentos prohibidos:</span> {r.prohibitedFoods}</li>}
              {r.rituals && <li><span style={{ opacity: 0.65 }}>Rituales:</span> {r.rituals}</li>}
            </ul>
          </div>

          {vetParts.length > 0 && (
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(33, 57, 44, 0.1)', fontSize: 12.5, opacity: 0.85 }}>
              {vetParts.map(([k, v], i) => (
                <span key={k}>
                  {i > 0 && <span style={{ opacity: 0.4, margin: '0 6px' }}>·</span>}
                  <span style={{ opacity: 0.6 }}>{k}:</span> {v}
                </span>
              ))}
            </div>
          )}

          {r.submittedAt && (
            <div style={{ marginTop: 8, fontSize: 11, opacity: 0.55, fontStyle: 'italic' }}>
              Formulario enviado: {fmtDateTime(r.submittedAt)}
            </div>
          )}
        </div>
      ) : (
        <div style={{
          marginTop: 14, padding: '12px 14px',
          background: 'rgba(162, 58, 42, 0.08)',
          border: `1px dashed ${C.brick}`,
          borderRadius: 8, fontSize: 13.5, color: C.ink,
        }}>
          <strong style={{ color: C.brick }}>Sin ficha HubSpot.</strong>{' '}
          Pedir al cliente que rellene el formulario de admisión antes de la entrada.
        </div>
      )}
    </article>
  );
}

function CardList({ items, emptyText }) {
  const isMobile = useIsMobile();
  if (items.length === 0) {
    return (
      <div style={{
        margin: isMobile ? '0 16px' : '0 32px', padding: 28,
        background: 'rgba(33, 57, 44, 0.04)',
        borderRadius: 12, color: C.ink, opacity: 0.65,
        fontSize: 14, textAlign: 'center',
      }}>
        {emptyText}
      </div>
    );
  }
  return (
    <div style={{ padding: isMobile ? '0 16px 60px' : '0 32px 60px' }}>
      {items.map((r) => <ReservationDetailCard key={r.id} r={r} />)}
    </div>
  );
}

function ArrivalsTodayView({ merged }) {
  const today = todayKey();
  const items = useMemo(() =>
    merged
      .filter((r) => dateKey(r.arrival) === today)
      .sort((a, b) => (a.arrival?.getTime() || 0) - (b.arrival?.getTime() || 0)),
    [merged, today]
  );
  return (
    <div>
      <PageHeader title="Llegadas hoy" subtitle={`${items.length} ${items.length === 1 ? 'reserva' : 'reservas'}`} />
      <CardList items={items} emptyText="Sin llegadas previstas hoy." />
    </div>
  );
}

function DeparturesTodayView({ merged }) {
  const today = todayKey();
  const items = useMemo(() =>
    merged
      .filter((r) => dateKey(r.departure) === today)
      .sort((a, b) => (a.departure?.getTime() || 0) - (b.departure?.getTime() || 0)),
    [merged, today]
  );
  return (
    <div>
      <PageHeader title="Salidas hoy" subtitle={`${items.length} ${items.length === 1 ? 'reserva' : 'reservas'}`} />
      <CardList items={items} emptyText="Sin salidas previstas hoy." />
    </div>
  );
}

function InHouseView({ merged }) {
  const items = useMemo(() => {
    const t = new Date();
    return merged
      .filter((r) => r.arrival && r.departure && r.arrival <= t && r.departure >= t)
      .sort((a, b) => (a.departure?.getTime() || 0) - (b.departure?.getTime() || 0));
  }, [merged]);
  return (
    <div>
      <PageHeader title="In-House" subtitle={`${items.length} ${items.length === 1 ? 'perro alojado' : 'perros alojados'}`} />
      <CardList items={items} emptyText="Nadie alojado ahora mismo." />
    </div>
  );
}

function ClientsView({ hubspot, merged, pending, dogExtras, onSaveExtra, focusId }) {
  const isMobile = useIsMobile();
  const [query, setQuery] = useState('');

  // When deep-linked from the dashboard (#/clients/<id>), scroll the focused
  // ficha into view. ClientRow auto-expands itself via the autoExpand prop.
  useEffect(() => {
    if (!focusId) return;
    const el = document.getElementById(`client-${focusId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusId]);

  const unique = useMemo(() => {
    // Primary source: every parsed HubSpot row, regardless of arrival date.
    // Falls back to merged + pending if hubspot prop is missing (warm cache before refresh).
    const source = (hubspot && hubspot.length > 0)
      ? hubspot
      : [...merged.filter((r) => r._hubspot).map((r) => r._hubspot), ...pending];
    const map = new Map();
    let anonymous = 0;
    for (const h of source) {
      const key = h.id || `anon-${anonymous++}`;
      const existing = map.get(key);
      if (!existing || (h.submittedAt?.getTime() || 0) > (existing.submittedAt?.getTime() || 0)) {
        // Stamp the dedup key onto the record so React rows always have a unique
        // key, even when the HubSpot export omits Conversion ID / Contact ID.
        map.set(key, h.id ? h : { ...h, id: key });
      }
    }
    return Array.from(map.values()).sort((a, b) => (b.submittedAt?.getTime() || 0) - (a.submittedAt?.getTime() || 0));
  }, [hubspot, merged, pending]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (!q) return unique;
    return unique.filter((h) => {
      const hay = [h.guest, h.pet, h.email, h.phone, h.breed, h.address]
        .filter(Boolean).join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      return hay.includes(q);
    });
  }, [unique, query]);

  return (
    <div>
      <PageHeader title="Clientes" subtitle={`${unique.length} ${unique.length === 1 ? 'ficha HubSpot' : 'fichas HubSpot'}`} />
      <div style={{ padding: isMobile ? '0 16px 16px' : '0 32px 16px' }}>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por dueño, perro, email, teléfono..."
          className="input"
          style={{
            width: '100%', padding: '10px 14px',
            border: '1px solid rgba(33, 57, 44, 0.2)',
            borderRadius: 8, fontSize: 14, fontFamily: 'inherit',
          }}
        />
        {query && (
          <div style={{ marginTop: 6, fontSize: 12, color: C.ink, opacity: 0.55 }}>
            {filtered.length} {filtered.length === 1 ? 'resultado' : 'resultados'}
          </div>
        )}
      </div>
      <div style={{ padding: isMobile ? '0 16px 60px' : '0 32px 60px' }}>
        {filtered.length === 0 ? (
          <div style={{ padding: 28, background: 'rgba(33, 57, 44, 0.04)', borderRadius: 12, color: C.ink, opacity: 0.6, fontSize: 14, textAlign: 'center' }}>
            {query ? 'Sin coincidencias.' : 'Sin fichas HubSpot.'}
          </div>
        ) : (
          filtered.map((h) => <ClientRow key={h.id} h={h} extra={dogExtras?.[h.id]} onSaveExtra={onSaveExtra} autoExpand={!!focusId && h.id === focusId} />)
        )}
      </div>
    </div>
  );
}

function ClientRow({ h, extra, onSaveExtra, autoExpand = false }) {
  const [expanded, setExpanded] = useState(autoExpand);
  useEffect(() => { if (autoExpand) setExpanded(true); }, [autoExpand]);
  const meta = [h.breed, h.size, h.sex, h.age && `${h.age} años`, h.weight && `${h.weight} kg`].filter(Boolean).join(' · ');
  const contact = [h.email, h.phone, h.address].filter(Boolean).join(' · ');
  return (
    <div id={`client-${h.id}`} style={{
      marginBottom: 8,
      background: C.cream, border: `1px solid ${autoExpand ? C.ink : 'rgba(33, 57, 44, 0.12)'}`,
      borderRadius: 10, overflow: 'hidden',
    }}>
      <button
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        style={{
          display: 'block', width: '100%', textAlign: 'left',
          padding: '14px 18px',
          background: expanded ? 'rgba(33, 57, 44, 0.04)' : 'transparent',
          border: 'none', cursor: 'pointer', color: 'inherit', font: 'inherit',
          transition: 'background 160ms ease',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{
              display: 'inline-block', width: 14,
              transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)',
              transition: 'transform 160ms ease',
              opacity: 0.55, fontSize: 12,
            }}>›</span>
            <span className="display" style={{ fontSize: 22, lineHeight: 1 }}>{h.pet || '—'}</span>
            {h.guest && <span style={{ marginLeft: 4, fontSize: 13, opacity: 0.7 }}>· {h.guest}</span>}
          </div>
          {h.submittedAt && (
            <span className="eyebrow eyebrow-sm" style={{ opacity: 0.5 }}>
              Formulario: {h.submittedAt.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
          )}
        </div>
        {meta && <div style={{ marginTop: 4, marginLeft: 22, fontSize: 13, opacity: 0.85 }}>{meta}</div>}
        {contact && <div style={{ marginTop: 3, marginLeft: 22, fontSize: 12, opacity: 0.65 }}>{contact}</div>}
      </button>

      {expanded && <ClientDetailPanel h={h} extra={extra} onSaveExtra={onSaveExtra} />}
    </div>
  );
}

// Editor state for a dog's photo + comments. Server state arrives via `extra`
// (fetched from the dog_extras sheet); edits go back through `onSaveExtra`.
// Comment writes are debounced; photo changes flush any pending comment in the
// same write so the two fields can't race each other to the sheet.
function useDogExtrasEditor(dogId, extra, onSaveExtra) {
  const [comments, setComments] = useState(extra?.comments || '');
  const photo = extra?.photo || '';
  const dirty = useRef(false);
  const timer = useRef(null);

  // Adopt server comments on refresh only while the field is untouched.
  useEffect(() => {
    if (!dirty.current) setComments(extra?.comments || '');
  }, [extra?.comments]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const onCommentsChange = (val) => {
    dirty.current = true;
    setComments(val);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onSaveExtra(dogId, { comments: val }), 800);
  };

  const setPhoto = (dataUrl) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    onSaveExtra(dogId, { photo: dataUrl, comments });
  };

  return { comments, onCommentsChange, photo, setPhoto };
}

// Square avatar with click-to-upload. Downscales to 256px JPEG so a phone
// photo doesn't blow past the localStorage quota.
function DogPhoto({ photo, name, onChange }) {
  const inputRef = useRef(null);

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale, hgt = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - hgt) / 2, w, hgt);
        onChange(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const initial = (name || '?').trim().charAt(0).toUpperCase();

  return (
    <div style={{ flexShrink: 0 }}>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        title={photo ? 'Cambiar foto' : 'Añadir foto'}
        style={{
          width: 96, height: 96, borderRadius: 14, padding: 0, cursor: 'pointer',
          overflow: 'hidden', position: 'relative',
          border: `1px solid ${photo ? 'rgba(33,57,44,0.18)' : 'rgba(33,57,44,0.25)'}`,
          background: photo ? C.cream : 'rgba(33,57,44,0.05)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        {photo ? (
          <img src={photo} alt={name || 'Foto del perro'} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        ) : (
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, color: C.ink, opacity: 0.55 }}>
            <span className="display" style={{ fontSize: 30, lineHeight: 1 }}>{initial}</span>
            <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.04em' }}>+ Foto</span>
          </span>
        )}
      </button>
      {photo && (
        <button
          type="button"
          onClick={() => onChange('')}
          style={{
            display: 'block', width: 96, marginTop: 4, padding: '2px 0',
            background: 'none', border: 'none', cursor: 'pointer',
            color: C.brick, fontSize: 11, fontWeight: 600, fontFamily: 'inherit',
          }}
        >
          Quitar foto
        </button>
      )}
      <input ref={inputRef} type="file" accept="image/*" onChange={handleFile} style={{ display: 'none' }} />
    </div>
  );
}

function ClientDetailPanel({ h, extra, onSaveExtra }) {
  const { comments, onCommentsChange, photo, setPhoto } = useDogExtrasEditor(h.id, extra, onSaveExtra);
  const yesNo = (v) => v === true ? 'Sí' : v === false ? 'No' : '—';
  const sterilizedText = yesNo(h.sterilized);
  const headline = [h.breed, h.size, h.sex, h.age && `${h.age} años`].filter(Boolean).join(' · ');

  const profile = [
    ['Raza', h.breed], ['Tamaño', h.size], ['Sexo', h.sex],
    ['Edad', h.age], ['Peso (kg)', h.weight], ['Fecha de nacimiento', h.birthDate],
    ['Nº de chip', h.chip], ['Cartilla sanitaria', h.healthCard],
    ['Esterilizado', sterilizedText], ['Última vacunación', h.lastVaccination],
  ];
  const contactRows = [
    ['Email', h.email], ['Teléfono (WhatsApp)', h.phone],
    ['Dirección', h.address], ['Recogida/entrega', h.pickup],
  ];
  const stay = [
    ['Servicio', h.service],
    ['Entrada', h.arrival ? fmtDateTime(h.arrival) : '—'],
    ['Salida', h.departure ? fmtDateTime(h.departure) : '—'],
    ['Transporte', yesNo(h.transport)],
  ];
  const food = [
    ['Tipo', h.foodType], ['Marca', h.foodBrand], ['Cantidad diaria', h.foodAmount],
    ['Frecuencia', h.foodFrequency], ['Horario', h.foodSchedule],
    ['Premios', h.treats], ['Alimentos prohibidos', h.prohibitedFoods],
    ['Suplementos', h.supplements],
  ];
  const vet = [
    ['Clínica', h.vetClinic], ['Dirección clínica', h.vetAddress], ['Teléfono', h.vetPhone],
    ['Aseguradora', h.insurer],
    ['Emergencia 1', h.emergency1], ['Emergencia 2', h.emergency2],
  ];
  const authorizations = [
    ['Tratamiento veterinario de urgencia', h.authorizedMedical],
    ['Administración de medicación', h.authorizedMedication],
    ['Transporte', h.authorizedTransport],
    ['Uso de imágenes', h.authorizedImages],
  ];

  const allergiesText = h.allergies?.length > 0 ? h.allergies.join(', ') : 'Ninguna';
  const pathologiesText = h.pathologies?.length > 0 ? h.pathologies.join(', ') : 'Ninguna';

  return (
    <div className="fade-in" style={{
      borderTop: '1px solid rgba(33, 57, 44, 0.12)',
      padding: '16px 18px 18px',
      background: 'rgba(120, 217, 216, 0.06)',
      display: 'flex', flexDirection: 'column', gap: 14,
    }}>
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
        <DogPhoto photo={photo} name={h.pet} onChange={setPhoto} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="display" style={{ fontSize: 24, lineHeight: 1.05, color: C.ink }}>{h.pet || '—'}</div>
          {h.guest && <div style={{ fontSize: 13, opacity: 0.7, marginTop: 2 }}>{h.guest}</div>}
          {headline && <div style={{ fontSize: 13, opacity: 0.85, marginTop: 6 }}>{headline}</div>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {allergiesText !== 'Ninguna' && (
              <span style={{
                padding: '3px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 600,
                background: 'rgba(162, 58, 42, 0.1)', color: C.brick,
                border: '1px solid rgba(162, 58, 42, 0.3)',
              }}>Alergias: {allergiesText}</span>
            )}
            {pathologiesText !== 'Ninguna' && (
              <span style={{
                padding: '3px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 600,
                background: 'rgba(191, 178, 0, 0.12)', color: C.ink,
                border: '1px solid rgba(191, 178, 0, 0.4)',
              }}>Patología: {pathologiesText}</span>
            )}
          </div>
        </div>
      </div>

      <Section title="Contacto" rows={contactRows} />
      <Section title="Perfil del perro" rows={profile} />
      <Section title="Estancia" rows={stay} />

      <div>
        <SectionHeader>Salud</SectionHeader>
        <div style={{
          display: 'grid', gap: 8,
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        }}>
          <div style={{
            padding: '8px 12px', borderRadius: 6,
            background: 'rgba(162, 58, 42, 0.08)',
            border: '1px solid rgba(162, 58, 42, 0.3)',
          }}>
            <div className="eyebrow eyebrow-sm" style={{ color: C.brick, marginBottom: 2 }}>Alergias</div>
            <div style={{ fontSize: 13.5 }}>{allergiesText}</div>
          </div>
          <div style={{
            padding: '8px 12px', borderRadius: 6,
            background: 'rgba(33, 57, 44, 0.05)',
            border: '1px solid rgba(33, 57, 44, 0.15)',
          }}>
            <div className="eyebrow eyebrow-sm" style={{ opacity: 0.65, marginBottom: 2 }}>Patologías</div>
            <div style={{ fontSize: 13.5 }}>{pathologiesText}</div>
          </div>
        </div>
        {h.medications?.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <div className="eyebrow eyebrow-sm" style={{ opacity: 0.65, marginBottom: 4 }}>Medicación</div>
            <ul style={{ margin: '0 0 0 18px', padding: 0, fontSize: 13 }}>
              {h.medications.map((m, i) => (
                <li key={i}>
                  <strong>{m.name}</strong>
                  {m.dose && <> · {m.dose}</>}
                  {m.schedule && <> · {m.schedule}</>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {h.medicalNotes && (
          <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.45 }}>
            <span style={{ opacity: 0.6 }}>Notas médicas:</span> {h.medicalNotes}
          </div>
        )}
      </div>

      <Section title="Alimentación" rows={food} />

      {(h.rituals || h.notes) && (
        <div>
          <SectionHeader>Rituales y notas</SectionHeader>
          {h.rituals && (
            <div style={{ fontSize: 13, lineHeight: 1.45, marginBottom: 4 }}>
              <span style={{ opacity: 0.6 }}>Rituales:</span> {h.rituals}
            </div>
          )}
          {h.notes && (
            <div style={{ fontSize: 13, lineHeight: 1.45 }}>
              <span style={{ opacity: 0.6 }}>Observaciones:</span> {h.notes}
            </div>
          )}
        </div>
      )}

      <Section title="Veterinario y emergencias" rows={vet} />

      <div>
        <SectionHeader>Autorizaciones</SectionHeader>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {authorizations.map(([label, on]) => (
            <span key={label} style={{
              display: 'inline-flex', alignItems: 'center',
              padding: '4px 10px', borderRadius: 999,
              background: on ? 'rgba(120, 217, 216, 0.25)' : 'rgba(162, 58, 42, 0.08)',
              color: on ? C.ink : C.brick,
              border: `1px solid ${on ? C.celeste : 'rgba(162, 58, 42, 0.3)'}`,
              fontSize: 12, fontWeight: 600,
            }}>
              {label}: {yesNo(on)}
            </span>
          ))}
        </div>
      </div>

      <div>
        <SectionHeader>Comentarios del equipo</SectionHeader>
        <textarea
          value={comments}
          onChange={(e) => onCommentsChange(e.target.value)}
          placeholder="Notas internas sobre este perro (comportamiento, preferencias, recordatorios)…"
          rows={3}
          style={{
            width: '100%', resize: 'vertical', padding: '10px 12px',
            border: '1px solid rgba(33, 57, 44, 0.2)', borderRadius: 8,
            fontSize: 13.5, lineHeight: 1.45, fontFamily: 'inherit', color: C.ink,
            background: C.cream, boxSizing: 'border-box',
          }}
        />
        <div style={{ fontSize: 11, opacity: 0.5, marginTop: 3 }}>Se guarda automáticamente y se comparte con el equipo.</div>
      </div>

      {(h.id || h.submittedAt) && (
        <div style={{ marginTop: 4, fontSize: 11, opacity: 0.55, fontStyle: 'italic' }}>
          {h.id && <>HubSpot ID: {h.id}</>}
          {h.id && h.submittedAt && ' · '}
          {h.submittedAt && <>Formulario enviado: {fmtDateTime(h.submittedAt)}</>}
        </div>
      )}
    </div>
  );
}

function SectionHeader({ children }) {
  return (
    <div className="eyebrow" style={{
      color: C.ink, marginBottom: 8, paddingBottom: 5,
      borderBottom: '1.5px solid rgba(33, 57, 44, 0.18)',
    }}>{children}</div>
  );
}

function Section({ title, rows }) {
  const visible = rows.filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== '—');
  if (visible.length === 0) return null;
  return (
    <div>
      <SectionHeader>{title}</SectionHeader>
      <div style={{
        display: 'grid', gap: '4px 16px',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        fontSize: 13, lineHeight: 1.45,
      }}>
        {visible.map(([k, v]) => (
          <div key={k}>
            <span style={{ opacity: 0.6 }}>{k}:</span> <strong>{v}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

// Transport legs for a reservation, as calendar jobs.
//   ida    → pickup on the arrival date
//   vuelta → dropoff on the departure date
//   tardia → late checkout on the departure date (coordination, not a trip)
// "Con Transporte" rates (e.g. daycare) imply both pickup and dropoff even when
// no explicit "Transporte ida/vuelta" product line exists.
function transportJobsForRow(r) {
  const products = String(r.products || '');
  const needsTransport = rateNeedsTransport(r.rateName);
  const hasIda = /transporte\s*ida/i.test(products) || needsTransport;
  const hasVuelta = /transporte\s*vuelta/i.test(products) || needsTransport;
  const hasTransport = hasIda || hasVuelta;
  // Late checkout is only relevant here when the dog actually has transport —
  // it shifts the dropoff time. A booking with late checkout but no transport
  // (owner picks up) is not a transport job and must not appear in this view.
  const hasTardia = hasTransport && /salida\s*tard/i.test(products);
  const out = [];
  if (hasIda && r.arrival) out.push({ kind: 'ida', time: r.arrival, r });
  if (hasVuelta && r.departure) out.push({ kind: 'vuelta', time: r.departure, r });
  if (hasTardia && r.departure) out.push({ kind: 'tardia', time: r.departure, r });
  return out;
}

// Cell shading by activity count that day (shared by the calendar views).
const CALENDAR_TIERS = [
  { max: 0, bg: '#f0e9d6', fg: '#6b7d72' },
  { max: 2, bg: '#c9d5a0', fg: '#3d5a1f' },
  { max: 5, bg: '#8fb070', fg: '#1a2d10' },
  { max: Infinity, bg: '#2d5239', fg: '#dde839' },
];
function calendarTier(n) {
  for (const t of CALENDAR_TIERS) if (n <= t.max) return t;
  return CALENDAR_TIERS[CALENDAR_TIERS.length - 1];
}

const WEEKDAYS_ES_MON = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'];

function TransportsView({ merged, now = new Date() }) {
  const [cursor, setCursor] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState(null);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  // All transport jobs across the dataset (recomputed only when data changes).
  const allJobs = useMemo(() => {
    const out = [];
    merged.forEach((r) => { transportJobsForRow(r).forEach((j) => out.push(j)); });
    return out;
  }, [merged]);

  // Per-day buckets for the visible month.
  const days = useMemo(() => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const byDay = new Map();
    for (let d = 1; d <= daysInMonth; d++) {
      byDay.set(d, { day: d, date: new Date(year, month, d), ida: 0, vuelta: 0, tardia: 0, jobs: [] });
    }
    allJobs.forEach((j) => {
      const t = j.time;
      if (t.getFullYear() !== year || t.getMonth() !== month) return;
      const bucket = byDay.get(t.getDate());
      if (!bucket) return;
      bucket[j.kind] += 1;
      bucket.jobs.push(j);
    });
    for (const b of byDay.values()) {
      b.trips = b.ida + b.vuelta;
      b.jobs.sort((a, c) => a.time.getTime() - c.time.getTime());
    }
    return Array.from(byDay.values());
  }, [allJobs, year, month]);

  const totals = useMemo(() => {
    const trips = days.reduce((a, d) => a + d.trips, 0);
    const ida = days.reduce((a, d) => a + d.ida, 0);
    const vuelta = days.reduce((a, d) => a + d.vuelta, 0);
    const avg = days.length > 0 ? trips / days.length : 0;
    let peak = days[0] || { trips: 0, day: 1 };
    for (const d of days) if (d.trips > peak.trips) peak = d;
    return { trips, ida, vuelta, avg, peak };
  }, [days]);

  const goPrev = () => setCursor(new Date(year, month - 1, 1));
  const goNext = () => setCursor(new Date(year, month + 1, 1));
  const goToday = () => setCursor(new Date(now.getFullYear(), now.getMonth(), 1));

  // First weekday of month, Monday-first (0 = Mon, 6 = Sun)
  const firstWeekday = (() => {
    const js = new Date(year, month, 1).getDay();
    return js === 0 ? 6 : js - 1;
  })();
  const cells = [...Array(firstWeekday).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);

  const monthLabel = `${MONTH_ES[month]} ${year}`.toUpperCase();
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() === month;

  return (
    <div className="tv-page" style={{ padding: '32px 32px 80px', maxWidth: 1280, margin: '0 auto' }}>
      <style>{`
        .tv-kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px; }
        .tv-weekday-row { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin-bottom: 8px; }
        .tv-calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; }
        @media (max-width: 760px) {
          .tv-page { padding: 20px 12px 60px !important; }
          .tv-header-title { font-size: 38px !important; }
          .tv-header-nav { width: 100%; justify-content: space-between; }
          .tv-kpi-grid { grid-template-columns: repeat(2, 1fr); gap: 10px; }
          .tv-kpi-value { font-size: 32px !important; }
          .tv-cal-tile { padding: 10px 8px !important; }
          .tv-weekday-row { gap: 3px !important; margin-bottom: 6px; }
          .tv-weekday-row > div { font-size: 9px !important; padding: 0 !important; }
          .tv-calendar-grid { gap: 3px !important; }
          .tv-cell { min-height: 54px !important; padding: 4px 2px !important; }
          .tv-cell-day { font-size: 13px !important; }
          .tv-cell-bottom { justify-content: center !important; gap: 2px !important; margin-top: 3px !important; }
          .tv-badge-trips { font-size: 10px !important; padding: 1px 5px !important; }
          .tv-badge-ida, .tv-badge-vuelta { width: 6px; height: 6px; padding: 0 !important; font-size: 0 !important; line-height: 0; overflow: hidden; }
          .tv-pad { min-height: 54px !important; }
        }
      `}</style>

      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16, marginBottom: 28 }}>
        <div>
          <h1 className="display tv-header-title" style={{ fontSize: 56, lineHeight: 0.95, color: C.ink, marginBottom: 6 }}>
            Transportes
          </h1>
          <div className="eyebrow" style={{ opacity: 0.65 }}>
            RECOGIDAS · ENTREGAS · {monthLabel}
          </div>
        </div>
        <div className="tv-header-nav" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button onClick={goPrev} className="btn secondary sm" style={{ padding: '8px 12px' }} aria-label="Mes anterior">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 3 L4 8 L10 13" /></svg>
          </button>
          <button onClick={goToday} className="btn secondary sm" style={{ minWidth: 110 }}>
            {monthLabel}
          </button>
          <button onClick={goNext} className="btn secondary sm" style={{ padding: '8px 12px' }} aria-label="Mes siguiente">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 3 L12 8 L6 13" /></svg>
          </button>
        </div>
      </header>

      {/* KPI strip */}
      <div className="tv-kpi-grid">
        <KpiTile label="Transportes mes" value={String(totals.trips)} sub={totals.trips === 1 ? 'viaje' : 'viajes'} />
        <KpiTile label="Promedio / día" value={totals.avg.toFixed(1)} sub={`sobre ${days.length} días`} />
        <KpiTile label="Recogidas" value={String(totals.ida)} sub="ida" />
        <KpiTile label="Entregas" value={String(totals.vuelta)} sub="vuelta" />
      </div>

      {/* Calendar */}
      <div className="tile tv-cal-tile" style={{ padding: 20 }}>
        <div className="tv-weekday-row">
          {WEEKDAYS_ES_MON.map((w) => (
            <div key={w} className="eyebrow eyebrow-sm" style={{ opacity: 0.6, textAlign: 'center', padding: '4px 0' }}>{w}</div>
          ))}
        </div>
        <div className="tv-calendar-grid">
          {cells.map((d, idx) => {
            if (!d) return <div key={`pad-${idx}`} className="tv-pad" style={{ minHeight: 86 }} />;
            const tier = calendarTier(d.trips);
            const isToday = isCurrentMonth && dateKey(d.date) === dateKey(now);
            const hasJobs = d.jobs.length > 0;
            return (
              <button
                key={d.day}
                className="tv-cell"
                onClick={() => { if (hasJobs) setSelectedDay(d); }}
                style={{
                  background: tier.bg, color: tier.fg, borderRadius: 12,
                  padding: '8px 10px', minHeight: 86,
                  display: 'flex', flexDirection: 'column',
                  boxShadow: isToday ? `0 0 0 2px ${C.amarillo}` : 'none',
                  transition: 'box-shadow 120ms ease',
                  position: 'relative', border: 'none', textAlign: 'left', font: 'inherit',
                  cursor: hasJobs ? 'pointer' : 'default',
                }}
                onMouseEnter={(e) => { if (hasJobs && !isToday) e.currentTarget.style.boxShadow = `0 0 0 1.5px ${C.ink}`; }}
                onMouseLeave={(e) => { if (!isToday) e.currentTarget.style.boxShadow = 'none'; }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span className="display tv-cell-day" style={{ fontSize: 18, lineHeight: 1 }}>{d.day}</span>
                </div>
                <div className="tv-cell-bottom" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', marginTop: 'auto' }}>
                  {d.trips > 0 && (
                    <span
                      className="tv-badge-trips"
                      title={`${d.trips} transporte${d.trips === 1 ? '' : 's'}`}
                      style={{ background: C.ink, color: C.amarillo, fontSize: 13, fontWeight: 700, padding: '3px 9px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
                        <circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" /><path d="M9 17h6" />
                      </svg>
                      {d.trips}
                    </span>
                  )}
                  {d.ida > 0 && (
                    <span className="tv-badge-ida" title="Recogidas (ida)" style={{ background: C.amarillo, color: C.ink, fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 999 }}>↓{d.ida}</span>
                  )}
                  {d.vuelta > 0 && (
                    <span className="tv-badge-vuelta" title="Entregas (vuelta)" style={{ background: C.celeste, color: C.ink, fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 999 }}>↑{d.vuelta}</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ background: C.ink, color: C.amarillo, fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999 }}>N</span>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', opacity: 0.7 }}>Transportes</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ background: C.amarillo, color: C.ink, fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 999 }}>↓N</span>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', opacity: 0.7 }}>Recogidas (ida)</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ background: C.celeste, color: C.ink, fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 999 }}>↑N</span>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', opacity: 0.7 }}>Entregas (vuelta)</span>
        </div>
      </div>

      {selectedDay && (
        <TransportDayModal day={selectedDay} onClose={() => setSelectedDay(null)} />
      )}
    </div>
  );
}

function KpiTile({ label, value, sub }) {
  return (
    <div className="tile dark" style={{ padding: 20 }}>
      <div className="eyebrow eyebrow-sm" style={{ color: C.cream, opacity: 0.7 }}>{label}</div>
      <div className="display tabular tv-kpi-value" style={{ fontSize: 44, lineHeight: 1, marginTop: 8, color: C.amarillo }}>{value}</div>
      {sub && <div className="eyebrow eyebrow-sm" style={{ color: C.cream, opacity: 0.55, marginTop: 6 }}>{sub}</div>}
    </div>
  );
}

function TransportDayModal({ day, onClose }) {
  useEffect(() => {
    const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const dateLabel = day.date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div
      onClick={onClose}
      className="tv-modal-overlay"
      style={{ position: 'fixed', inset: 0, background: 'rgba(33,57,44,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 24 }}
    >
      <style>{`
        @media (max-width: 760px) {
          .tv-modal-overlay { padding: 0 !important; align-items: flex-end !important; }
          .tv-modal-card { padding: 20px 16px calc(20px + env(safe-area-inset-bottom)) !important; max-height: 92vh !important; border-radius: 18px 18px 0 0 !important; }
        }
      `}</style>
      <div
        onClick={(e) => e.stopPropagation()}
        className="tile tv-modal-card"
        style={{ maxWidth: 640, width: '100%', maxHeight: '85vh', overflow: 'auto', padding: 32, background: C.cream }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, gap: 16 }}>
          <div>
            <div className="eyebrow eyebrow-sm" style={{ opacity: 0.65 }}>{dateLabel.toUpperCase()}</div>
            <h2 className="display" style={{ fontSize: 40, lineHeight: 1, marginTop: 6 }}>
              {day.trips} {day.trips === 1 ? 'transporte' : 'transportes'}
            </h2>
            <div className="eyebrow eyebrow-sm" style={{ opacity: 0.6, marginTop: 6 }}>
              {day.ida} recogida{day.ida === 1 ? '' : 's'} · {day.vuelta} entrega{day.vuelta === 1 ? '' : 's'}
              {day.tardia > 0 ? ` · ${day.tardia} salida${day.tardia === 1 ? '' : 's'} tardía${day.tardia === 1 ? '' : 's'}` : ''}
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            style={{ width: 36, height: 36, borderRadius: 999, border: `1.5px solid ${C.ink}`, background: 'transparent', cursor: 'pointer', fontSize: 16, fontWeight: 700, color: C.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >
            ✕
          </button>
        </div>
        <div>
          {day.jobs.map((j, i) => <TransportJobRow key={`${j.r.id}-${j.kind}-${i}`} job={j} />)}
        </div>
      </div>
    </div>
  );
}

const TRANSPORT_KIND = {
  ida:    { label: 'Pickup · Ida',    accent: C.celeste, eyebrow: C.ocre },
  vuelta: { label: 'Dropoff · Vuelta', accent: C.lila,    eyebrow: C.lila },
  tardia: { label: 'Salida tardía',    accent: C.ocre,    eyebrow: C.ocre },
};

function TransportJobRow({ job }) {
  const { kind, time, r } = job;
  const isIda = kind === 'ida';
  const isTransport = kind === 'ida' || kind === 'vuelta';
  const def = TRANSPORT_KIND[kind];
  const timeStr = `${pad2(time.getHours())}:${pad2(time.getMinutes())}`;
  const showTime = !(time.getHours() === 0 && time.getMinutes() === 0);
  const noAddress = !r.address;
  const noPhone = !r.phone;
  return (
    <div style={{
      padding: 14, marginBottom: 8,
      background: C.cream,
      border: `1px solid rgba(33, 57, 44, 0.12)`,
      borderLeft: `4px solid ${def.accent}`,
      borderRadius: 8,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="eyebrow eyebrow-sm" style={{ color: def.eyebrow, fontWeight: 700 }}>{def.label}</span>
          <div style={{ marginTop: 3 }}>
            <span className="display" style={{ fontSize: 20, lineHeight: 1 }}>{r.pet || '—'}</span>
            <span style={{ marginLeft: 8, fontSize: 13, opacity: 0.7 }}>· {r.guest || '—'}</span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {kind === 'tardia' && <span className="pastilla" style={{ background: C.brick, color: C.cream }}>Late Checkout</span>}
          {showTime && (
            <span className="display tabular" style={{ fontSize: 22, color: C.ink }}>{timeStr}</span>
          )}
        </div>
      </div>
      {isTransport ? (
        <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5 }}>
          <div>
            <span style={{ opacity: 0.6 }}>Tel:</span>{' '}
            {noPhone
              ? <span style={{ color: C.brick }}>Sin teléfono — pedir al cliente</span>
              : <strong>{r.phone}</strong>}
          </div>
          <div>
            <span style={{ opacity: 0.6 }}>{isIda ? 'Recogida en:' : 'Entrega en:'}</span>{' '}
            {noAddress
              ? <span style={{ color: C.brick }}>Sin dirección — falta ficha HubSpot o columna Dirección vacía</span>
              : <strong>{r.address}</strong>}
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5 }}>
          <span style={{ opacity: 0.6, fontWeight: 700 }}>Late Checkout:</span> Salida más tarde de lo habitual — coordinar entrega.
        </div>
      )}
    </div>
  );
}

function GroomingView({ merged }) {
  const isMobile = useIsMobile();
  const jobs = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const limit = new Date(today); limit.setDate(limit.getDate() + 30); limit.setHours(23, 59, 59, 999);
    const out = [];
    merged.forEach((r) => {
      const items = String(r.products || '')
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter((s) => /lavado|peluquer[íi]a/i.test(s));
      if (items.length === 0) return;
      if (!r.departure || r.departure < today || r.departure > limit) return;
      out.push({ time: r.departure, items, r });
    });
    out.sort((a, b) => a.time.getTime() - b.time.getTime());
    return out;
  }, [merged]);

  const byDay = useMemo(() => {
    const groups = new Map();
    jobs.forEach((j) => {
      const k = dateKey(j.time);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(j);
    });
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [jobs]);

  return (
    <div>
      <PageHeader title="Peluquería" subtitle={`Próximos 30 días · ${jobs.length} ${jobs.length === 1 ? 'servicio' : 'servicios'}`} />
      {byDay.length === 0 ? (
        <div style={{ margin: isMobile ? '0 16px 60px' : '0 32px 60px', padding: 28, background: 'rgba(33, 57, 44, 0.04)', borderRadius: 12, color: C.ink, opacity: 0.65, fontSize: 14, textAlign: 'center' }}>
          Sin servicios de peluquería programados en los próximos 30 días.
        </div>
      ) : (
        <div style={{ padding: isMobile ? '0 16px 60px' : '0 32px 60px' }}>
          {byDay.map(([dKey, dayJobs]) => <GroomingDayBlock key={dKey} dKey={dKey} jobs={dayJobs} />)}
        </div>
      )}
    </div>
  );
}

function GroomingDayBlock({ dKey, jobs }) {
  const date = new Date(dKey + 'T00:00:00');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);
  let label;
  if (date.getTime() === today.getTime()) label = 'Hoy';
  else if (date.getTime() === tomorrow.getTime()) label = 'Mañana';
  else label = `${WEEKDAY_ES[date.getDay()]} ${date.getDate()} ${MONTH_ES[date.getMonth()]}`;
  return (
    <section style={{ marginBottom: 24 }}>
      <h3 className="display" style={{ fontSize: 22, color: C.ink, margin: '0 0 10px', textTransform: 'capitalize' }}>{label}</h3>
      {jobs.map((j, i) => <GroomingJobRow key={`${j.r.id}-${i}`} job={j} />)}
    </section>
  );
}

function GroomingJobRow({ job }) {
  const { time, items, r } = job;
  const accent = C.lila;
  const timeStr = `${pad2(time.getHours())}:${pad2(time.getMinutes())}`;
  const showTime = !(time.getHours() === 0 && time.getMinutes() === 0);
  const noPhone = !r.phone;
  return (
    <div style={{
      padding: 14, marginBottom: 8,
      background: C.cream,
      border: `1px solid rgba(33, 57, 44, 0.12)`,
      borderLeft: `4px solid ${accent}`,
      borderRadius: 8,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="eyebrow eyebrow-sm" style={{ color: C.lila, fontWeight: 700 }}>Salida · Peluquería</span>
          <div style={{ marginTop: 3 }}>
            <span className="display" style={{ fontSize: 20, lineHeight: 1 }}>{r.pet || '—'}</span>
            <span style={{ marginLeft: 8, fontSize: 13, opacity: 0.7 }}>· {r.guest || '—'}</span>
          </div>
        </div>
        {showTime && (
          <span className="display tabular" style={{ fontSize: 22, color: C.ink }}>{timeStr}</span>
        )}
      </div>
      <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5 }}>
        <div>
          <span style={{ opacity: 0.6 }}>Servicio:</span>{' '}
          <strong>{items.join(', ')}</strong>
        </div>
        <div>
          <span style={{ opacity: 0.6 }}>Tel:</span>{' '}
          {noPhone
            ? <span style={{ color: C.brick }}>Sin teléfono — pedir al cliente</span>
            : <strong>{r.phone}</strong>}
        </div>
      </div>
    </div>
  );
}

// A guardería/prueba service for a reservation (daycare or trial day).
function guarderiaJobForRow(r) {
  const isGuarderia = /guarder/i.test(`${r.spaceType || ''} ${r.service || ''} ${r.rateName || ''}`);
  if (!isGuarderia) return null;
  const time = r.arrival || r.departure;
  if (!time) return null;
  const hasTransport = rateNeedsTransport(r.rateName) || /transporte/i.test(String(r.products || ''));
  return { time, hasTransport, r };
}

function GuarderiaView({ merged, now = new Date() }) {
  const [cursor, setCursor] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState(null);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const allJobs = useMemo(() => {
    const out = [];
    merged.forEach((r) => { const j = guarderiaJobForRow(r); if (j) out.push(j); });
    return out;
  }, [merged]);

  const days = useMemo(() => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const byDay = new Map();
    for (let d = 1; d <= daysInMonth; d++) {
      byDay.set(d, { day: d, date: new Date(year, month, d), count: 0, transport: 0, jobs: [] });
    }
    allJobs.forEach((j) => {
      const t = j.time;
      if (t.getFullYear() !== year || t.getMonth() !== month) return;
      const bucket = byDay.get(t.getDate());
      if (!bucket) return;
      bucket.count += 1;
      if (j.hasTransport) bucket.transport += 1;
      bucket.jobs.push(j);
    });
    for (const b of byDay.values()) b.jobs.sort((a, c) => a.time.getTime() - c.time.getTime());
    return Array.from(byDay.values());
  }, [allJobs, year, month]);

  const totals = useMemo(() => {
    const count = days.reduce((a, d) => a + d.count, 0);
    const transport = days.reduce((a, d) => a + d.transport, 0);
    const avg = days.length > 0 ? count / days.length : 0;
    let peak = days[0] || { count: 0, day: 1 };
    for (const d of days) if (d.count > peak.count) peak = d;
    return { count, transport, avg, peak };
  }, [days]);

  const goPrev = () => setCursor(new Date(year, month - 1, 1));
  const goNext = () => setCursor(new Date(year, month + 1, 1));
  const goToday = () => setCursor(new Date(now.getFullYear(), now.getMonth(), 1));

  const firstWeekday = (() => {
    const js = new Date(year, month, 1).getDay();
    return js === 0 ? 6 : js - 1;
  })();
  const cells = [...Array(firstWeekday).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);

  const monthLabel = `${MONTH_ES[month]} ${year}`.toUpperCase();
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() === month;

  return (
    <div className="tv-page" style={{ padding: '32px 32px 80px', maxWidth: 1280, margin: '0 auto' }}>
      <style>{`
        .tv-kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px; }
        .tv-weekday-row { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin-bottom: 8px; }
        .tv-calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; }
        @media (max-width: 760px) {
          .tv-page { padding: 20px 12px 60px !important; }
          .tv-header-title { font-size: 38px !important; }
          .tv-header-nav { width: 100%; justify-content: space-between; }
          .tv-kpi-grid { grid-template-columns: repeat(2, 1fr); gap: 10px; }
          .tv-kpi-value { font-size: 32px !important; }
          .tv-cal-tile { padding: 10px 8px !important; }
          .tv-weekday-row { gap: 3px !important; margin-bottom: 6px; }
          .tv-weekday-row > div { font-size: 9px !important; padding: 0 !important; }
          .tv-calendar-grid { gap: 3px !important; }
          .tv-cell { min-height: 54px !important; padding: 4px 2px !important; }
          .tv-cell-day { font-size: 13px !important; }
          .tv-cell-bottom { justify-content: center !important; gap: 2px !important; margin-top: 3px !important; }
          .tv-badge-trips { font-size: 10px !important; padding: 1px 5px !important; }
          .tv-badge-ida { width: 6px; height: 6px; padding: 0 !important; font-size: 0 !important; line-height: 0; overflow: hidden; }
          .tv-pad { min-height: 54px !important; }
        }
      `}</style>

      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16, marginBottom: 28 }}>
        <div>
          <h1 className="display tv-header-title" style={{ fontSize: 56, lineHeight: 0.95, color: C.ink, marginBottom: 6 }}>
            Guardería/Prueba
          </h1>
          <div className="eyebrow" style={{ opacity: 0.65 }}>
            DÍAS DE GUARDERÍA · PRUEBAS · {monthLabel}
          </div>
        </div>
        <div className="tv-header-nav" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button onClick={goPrev} className="btn secondary sm" style={{ padding: '8px 12px' }} aria-label="Mes anterior">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 3 L4 8 L10 13" /></svg>
          </button>
          <button onClick={goToday} className="btn secondary sm" style={{ minWidth: 110 }}>
            {monthLabel}
          </button>
          <button onClick={goNext} className="btn secondary sm" style={{ padding: '8px 12px' }} aria-label="Mes siguiente">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 3 L12 8 L6 13" /></svg>
          </button>
        </div>
      </header>

      {/* KPI strip */}
      <div className="tv-kpi-grid">
        <KpiTile label="Guarderías mes" value={String(totals.count)} sub={totals.count === 1 ? 'servicio' : 'servicios'} />
        <KpiTile label="Promedio / día" value={totals.avg.toFixed(1)} sub={`sobre ${days.length} días`} />
        <KpiTile label="Día pico" value={String(totals.peak.count || 0)} sub={totals.peak.count ? `día ${totals.peak.day}` : '—'} />
        <KpiTile label="Con transporte" value={String(totals.transport)} sub="recogida/entrega" />
      </div>

      {/* Calendar */}
      <div className="tile tv-cal-tile" style={{ padding: 20 }}>
        <div className="tv-weekday-row">
          {WEEKDAYS_ES_MON.map((w) => (
            <div key={w} className="eyebrow eyebrow-sm" style={{ opacity: 0.6, textAlign: 'center', padding: '4px 0' }}>{w}</div>
          ))}
        </div>
        <div className="tv-calendar-grid">
          {cells.map((d, idx) => {
            if (!d) return <div key={`pad-${idx}`} className="tv-pad" style={{ minHeight: 86 }} />;
            const tier = calendarTier(d.count);
            const isToday = isCurrentMonth && dateKey(d.date) === dateKey(now);
            const hasJobs = d.jobs.length > 0;
            return (
              <button
                key={d.day}
                className="tv-cell"
                onClick={() => { if (hasJobs) setSelectedDay(d); }}
                style={{
                  background: tier.bg, color: tier.fg, borderRadius: 12,
                  padding: '8px 10px', minHeight: 86,
                  display: 'flex', flexDirection: 'column',
                  boxShadow: isToday ? `0 0 0 2px ${C.amarillo}` : 'none',
                  transition: 'box-shadow 120ms ease',
                  position: 'relative', border: 'none', textAlign: 'left', font: 'inherit',
                  cursor: hasJobs ? 'pointer' : 'default',
                }}
                onMouseEnter={(e) => { if (hasJobs && !isToday) e.currentTarget.style.boxShadow = `0 0 0 1.5px ${C.ink}`; }}
                onMouseLeave={(e) => { if (!isToday) e.currentTarget.style.boxShadow = 'none'; }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span className="display tv-cell-day" style={{ fontSize: 18, lineHeight: 1 }}>{d.day}</span>
                </div>
                <div className="tv-cell-bottom" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', marginTop: 'auto' }}>
                  {d.count > 0 && (
                    <span
                      className="tv-badge-trips"
                      title={`${d.count} guardería${d.count === 1 ? '' : 's'} / prueba${d.count === 1 ? '' : 's'}`}
                      style={{ background: C.brick, color: C.cream, fontSize: 13, fontWeight: 700, padding: '3px 9px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" stroke="none">
                        <ellipse cx="6" cy="9" rx="2" ry="2.6" /><ellipse cx="12" cy="6.5" rx="2" ry="2.8" /><ellipse cx="18" cy="9" rx="2" ry="2.6" />
                        <path d="M12 11c-3 0-5.5 2.4-5.5 4.8C6.5 18 8.6 19 12 19s5.5-1 5.5-3.2C17.5 13.4 15 11 12 11z" />
                      </svg>
                      {d.count}
                    </span>
                  )}
                  {d.transport > 0 && (
                    <span className="tv-badge-ida" title="Con transporte" style={{ background: C.ocre, color: C.ink, fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
                        <circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" /><path d="M9 17h6" />
                      </svg>
                      {d.transport}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ background: C.brick, color: C.cream, fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999 }}>N</span>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', opacity: 0.7 }}>Guarderías / pruebas</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ background: C.ocre, color: C.ink, fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 999 }}>N</span>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', opacity: 0.7 }}>Con transporte</span>
        </div>
      </div>

      {selectedDay && (
        <GuarderiaDayModal day={selectedDay} onClose={() => setSelectedDay(null)} />
      )}
    </div>
  );
}

function GuarderiaDayModal({ day, onClose }) {
  useEffect(() => {
    const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const dateLabel = day.date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div
      onClick={onClose}
      className="tv-modal-overlay"
      style={{ position: 'fixed', inset: 0, background: 'rgba(33,57,44,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 24 }}
    >
      <style>{`
        @media (max-width: 760px) {
          .tv-modal-overlay { padding: 0 !important; align-items: flex-end !important; }
          .tv-modal-card { padding: 20px 16px calc(20px + env(safe-area-inset-bottom)) !important; max-height: 92vh !important; border-radius: 18px 18px 0 0 !important; }
        }
      `}</style>
      <div
        onClick={(e) => e.stopPropagation()}
        className="tile tv-modal-card"
        style={{ maxWidth: 640, width: '100%', maxHeight: '85vh', overflow: 'auto', padding: 32, background: C.cream }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, gap: 16 }}>
          <div>
            <div className="eyebrow eyebrow-sm" style={{ opacity: 0.65 }}>{dateLabel.toUpperCase()}</div>
            <h2 className="display" style={{ fontSize: 40, lineHeight: 1, marginTop: 6 }}>
              {day.count} {day.count === 1 ? 'servicio' : 'servicios'}
            </h2>
            <div className="eyebrow eyebrow-sm" style={{ opacity: 0.6, marginTop: 6 }}>
              Guardería · Prueba{day.transport > 0 ? ` · ${day.transport} con transporte` : ''}
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            style={{ width: 36, height: 36, borderRadius: 999, border: `1.5px solid ${C.ink}`, background: 'transparent', cursor: 'pointer', fontSize: 16, fontWeight: 700, color: C.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >
            ✕
          </button>
        </div>
        <div>
          {day.jobs.map((j, i) => <GuarderiaJobRow key={`${j.r.id}-${i}`} job={j} />)}
        </div>
      </div>
    </div>
  );
}

function GuarderiaJobRow({ job }) {
  const { time, r } = job;
  const timeStr = `${pad2(time.getHours())}:${pad2(time.getMinutes())}`;
  const showTime = !(time.getHours() === 0 && time.getMinutes() === 0);
  const noPhone = !r.phone;
  return (
    <div style={{
      padding: 14, marginBottom: 8,
      background: C.cream,
      border: `1px solid rgba(33, 57, 44, 0.12)`,
      borderLeft: `4px solid ${C.brick}`,
      borderRadius: 8,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="eyebrow eyebrow-sm" style={{ color: C.brick, fontWeight: 700 }}>Guardería · Prueba</span>
          <div style={{ marginTop: 3 }}>
            <span className="display" style={{ fontSize: 20, lineHeight: 1 }}>{r.pet || '—'}</span>
            <span style={{ marginLeft: 8, fontSize: 13, opacity: 0.7 }}>· {r.guest || '—'}</span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="pastilla brick">Prueba</span>
          {showTime && (
            <span className="display tabular" style={{ fontSize: 22, color: C.ink }}>{timeStr}</span>
          )}
        </div>
      </div>
      <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5 }}>
        <div>
          <span style={{ opacity: 0.6 }}>Entrada:</span> <strong>{fmtDateTime(r.arrival)}</strong>
          {r.departure && (
            <>
              <span style={{ opacity: 0.6, marginLeft: 12 }}>Salida:</span> <strong>{fmtDateTime(r.departure)}</strong>
            </>
          )}
        </div>
        {r.spaceType && (
          <div><span style={{ opacity: 0.6 }}>Habitación:</span> <strong>{r.spaceType}</strong></div>
        )}
        <div>
          <span style={{ opacity: 0.6 }}>Tel:</span>{' '}
          {noPhone
            ? <span style={{ opacity: 0.55 }}>—</span>
            : <strong>{r.phone}</strong>}
        </div>
      </div>
    </div>
  );
}

/* ----------------------- rooms board (Habitaciones) ----------------------- */

// The building: two wings of 21 rooms each. Norte is numbered 1–21, Sur is
// lettered A–U. A room can hold more than one dog (siblings sharing).
const NORTE_ROOMS = Array.from({ length: 21 }, (_, i) => String(i + 1));
const SUR_ROOMS = Array.from({ length: 21 }, (_, i) => String.fromCharCode(65 + i)); // A..U
const ALL_ROOMS = [...NORTE_ROOMS, ...SUR_ROOMS];
const FEED_SLOTS = [
  { key: 'feed_9', label: '9h' },
  { key: 'feed_14', label: '14h' },
  { key: 'feed_20', label: '20h' },
];

function roomNum_(v) {
  const n = parseFloat(String(v == null ? '' : v).replace(',', '.').replace(/[^0-9.]/g, ''));
  return isNaN(n) ? 0 : n;
}

// Effective grams per feeding slot: HubSpot default (AP total ÷ AQ frequency,
// morning-first) unless staff overrode that slot on the board. '' = no meal.
function effectiveFeeding(r, ov) {
  ov = ov || {};
  const amount = roomNum_(r.foodAmount);
  const freq = Math.round(roomNum_(r.foodFrequency));
  const per = freq > 0 ? String(Math.round(amount / freq)) : '';
  const def = { feed_9: '', feed_14: '', feed_20: '' };
  if (freq === 1) def.feed_9 = per;
  else if (freq === 2) { def.feed_9 = per; def.feed_20 = per; }
  else if (freq >= 3) { def.feed_9 = per; def.feed_14 = per; def.feed_20 = per; }
  const pick = (k) => (ov[k] != null && String(ov[k]).trim() !== '' ? String(ov[k]).trim() : def[k]);
  return { feed_9: pick('feed_9'), feed_14: pick('feed_14'), feed_20: pick('feed_20') };
}

function shortDate_(d) {
  return d && !isNaN(d.getTime()) ? `${d.getDate()}/${d.getMonth() + 1}` : '—';
}

function FeedSlot({ label, value, isDefault, onCommit, setInteracting }) {
  const [v, setV] = useState(value == null ? '' : String(value));
  useEffect(() => { setV(value == null ? '' : String(value)); }, [value]);
  const commit = () => {
    setInteracting(false);
    if (String(value == null ? '' : value) !== v) onCommit(v.trim());
  };
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 11 }} onClick={(e) => e.stopPropagation()}>
      <span style={{ opacity: 0.55, fontWeight: 700 }}>{label}</span>
      <input
        value={v}
        onChange={(e) => setV(e.target.value.replace(/[^0-9]/g, ''))}
        onFocus={() => setInteracting(true)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        placeholder="—"
        inputMode="numeric"
        title={isDefault ? 'Ración por defecto (HubSpot). Edita para ajustar.' : 'Ración ajustada'}
        style={{
          width: 30, textAlign: 'center', fontSize: 11, padding: '2px 1px',
          border: `1px solid ${C.ink15}`, borderRadius: 5, background: C.cream,
          color: v ? C.ink : 'transparent', fontStyle: isDefault ? 'italic' : 'normal',
        }}
      />
      <span style={{ opacity: 0.4 }}>g</span>
    </label>
  );
}

function RoomDogCard({ dog, ov, selected, placed, onTap, onUnassign, onSaveFeed, setInteracting, onDragStart, onDragEnd }) {
  const feeding = effectiveFeeding(dog, ov);
  const isDefault = !(ov && (ov.feed_9 || ov.feed_14 || ov.feed_20));
  const meds = dog.medications || [];
  const hasMed = meds.length > 0 || (ov && ov.med_note);
  const medText = meds.map((m) => [m.name, m.dose].filter(Boolean).join(' · ')).filter(Boolean).join(' | ');
  return (
    <div
      draggable
      onDragStart={(e) => { onDragStart(); try { e.dataTransfer.setData('text/plain', dog._key); e.dataTransfer.effectAllowed = 'move'; } catch {} }}
      onDragEnd={onDragEnd}
      style={{
        border: selected ? `2px solid ${C.ink}` : `1px solid ${C.ink15}`,
        background: selected ? 'rgba(245,245,61,0.35)' : 'rgba(255,255,255,0.6)',
        borderRadius: 8, padding: '6px 8px', cursor: 'grab',
        boxShadow: selected ? '0 2px 8px rgba(33,57,44,0.18)' : 'none',
      }}
    >
      <div onClick={(e) => { e.stopPropagation(); onTap(); }} style={{ cursor: 'pointer' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span className="display" style={{ fontSize: 15, lineHeight: 1.1 }}>{dog.pet || dog.guest || '—'}</span>
          {hasMed && <span title={medText || 'Medicación'} style={{ fontSize: 11 }}>💊</span>}
        </div>
        <div style={{ fontSize: 11, opacity: 0.65 }}>
          {dog.guest || '—'} · {shortDate_(dog.arrival)}→{shortDate_(dog.departure)}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 5, flexWrap: 'wrap' }}>
        {FEED_SLOTS.map((s) => (
          <FeedSlot
            key={s.key}
            label={s.label}
            value={feeding[s.key]}
            isDefault={isDefault}
            onCommit={(val) => onSaveFeed(s.key, val)}
            setInteracting={setInteracting}
          />
        ))}
      </div>
      {medText && <div style={{ fontSize: 10.5, marginTop: 4, color: C.brick, lineHeight: 1.35 }}>{medText}</div>}
      {placed && (
        <button
          onClick={(e) => { e.stopPropagation(); onUnassign(); }}
          style={{ marginTop: 5, fontSize: 10, border: 'none', background: 'transparent', color: C.ink, opacity: 0.5, cursor: 'pointer', padding: 0 }}
        >
          ✕ sacar
        </button>
      )}
    </div>
  );
}

function RoomCell({ room, dogs, selectionActive, onRoomTap, onDrop, renderDog }) {
  const [over, setOver] = useState(false);
  const empty = dogs.length === 0;
  return (
    <div
      onClick={() => onRoomTap(room)}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onDrop(room); }}
      style={{
        display: 'flex', gap: 8, alignItems: 'stretch',
        border: `1px solid ${over ? C.ink : C.ink15}`,
        background: over ? 'rgba(120,217,216,0.25)' : (empty ? 'transparent' : 'rgba(33,57,44,0.03)'),
        borderRadius: 8, padding: 6, minHeight: 46,
        cursor: selectionActive ? 'pointer' : 'default',
        borderStyle: empty ? 'dashed' : 'solid',
      }}
    >
      <div style={{ width: 26, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span className="display tabular" style={{ fontSize: 15, opacity: empty ? 0.4 : 0.85 }}>{room}</span>
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {empty
          ? <span style={{ fontSize: 11, opacity: 0.35, alignSelf: 'center', fontStyle: 'italic' }}>{selectionActive ? 'colocar aquí' : 'libre'}</span>
          : dogs.map(renderDog)}
      </div>
    </div>
  );
}

function RoomColumn({ title, rooms, byRoom, selectionActive, onRoomTap, onDrop, renderDog }) {
  const occupied = rooms.filter((room) => (byRoom[room] || []).length > 0).length;
  return (
    <div style={{ flex: 1, minWidth: 260 }}>
      <div className="eyebrow eyebrow-sm" style={{ opacity: 0.7, marginBottom: 8, display: 'flex', justifyContent: 'space-between' }}>
        <span>{title}</span>
        <span style={{ opacity: 0.7 }}>{occupied}/{rooms.length}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {rooms.map((room) => (
          <RoomCell
            key={room}
            room={room}
            dogs={byRoom[room] || []}
            selectionActive={selectionActive}
            onRoomTap={onRoomTap}
            onDrop={onDrop}
            renderDog={renderDog}
          />
        ))}
      </div>
    </div>
  );
}

function RoomsView({ merged, roomBoard, onSaveRoom, onInteractingChange }) {
  const isMobile = useIsMobile();
  const [selected, setSelected] = useState(null);
  const [dragId, setDragId] = useState(null);
  const board = roomBoard || {};

  const setInteracting = (v) => { if (onInteractingChange) onInteractingChange(v); };

  // Dogs physically present today: in-house + today's arrivals/departures/daycare.
  const dogs = useMemo(() => {
    const t = new Date();
    const start = new Date(t); start.setHours(0, 0, 0, 0);
    const end = new Date(t); end.setHours(23, 59, 59, 999);
    return merged
      .filter((r) => r.arrival && r.departure && r.arrival <= end && r.departure >= start)
      .map((r) => ({ ...r, _key: String(r.confirmation || r.id || '') }))
      .filter((r) => r._key)
      .sort((a, b) => (a.pet || '').localeCompare(b.pet || ''));
  }, [merged]);

  const { byRoom, unplaced } = useMemo(() => {
    const map = {};
    const un = [];
    for (const d of dogs) {
      const room = String(board[d._key]?.room || '').trim();
      if (room && ALL_ROOMS.includes(room)) (map[room] = map[room] || []).push(d);
      else un.push(d);
    }
    return { byRoom: map, unplaced: un };
  }, [dogs, board]);

  const move = (reservation, room) => {
    if (!reservation) return;
    onSaveRoom(reservation, { room: room || '' });
    setSelected(null);
    setDragId(null);
    setInteracting(false);
  };
  const saveFeed = (reservation, slot, val) => onSaveRoom(reservation, { [slot]: val });

  const onDrop = (room) => { if (dragId) move(dragId, room); };
  const onRoomTap = (room) => { if (selected) move(selected, room); };

  const renderDog = (dog) => (
    <RoomDogCard
      key={dog._key}
      dog={dog}
      ov={board[dog._key]}
      placed
      selected={selected === dog._key}
      onTap={() => setSelected((c) => (c === dog._key ? null : dog._key))}
      onUnassign={() => move(dog._key, '')}
      onSaveFeed={(slot, val) => saveFeed(dog._key, slot, val)}
      setInteracting={setInteracting}
      onDragStart={() => { setDragId(dog._key); setInteracting(true); }}
      onDragEnd={() => { setDragId(null); setInteracting(false); }}
    />
  );

  const selectedDog = dogs.find((d) => d._key === selected);
  const placedCount = dogs.length - unplaced.length;

  return (
    <div>
      <PageHeader
        title="Habitaciones"
        subtitle={`${dogs.length} ${dogs.length === 1 ? 'perro hoy' : 'perros hoy'} · ${placedCount} en habitación · ${unplaced.length} sin asignar`}
      />
      <div style={{ padding: isMobile ? '0 16px 60px' : '0 32px 60px' }}>
        {selectedDog && (
          <div style={{ position: 'sticky', top: 8, zIndex: 5, marginBottom: 12, padding: '10px 14px', background: C.ink, color: C.cream, borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 14 }}>Moviendo <strong>{selectedDog.pet || selectedDog.guest}</strong> — toca una habitación (o el área "Sin asignar").</span>
            <button onClick={() => setSelected(null)} style={{ border: `1px solid ${C.cream}`, background: 'transparent', color: C.cream, borderRadius: 999, padding: '4px 12px', fontSize: 12, cursor: 'pointer' }}>Cancelar</button>
          </div>
        )}

        {/* Unassigned tray — also a drop target to pull a dog back out of a room. */}
        <div
          onClick={() => { if (selected) move(selected, ''); }}
          onDragOver={(e) => { e.preventDefault(); }}
          onDrop={(e) => { e.preventDefault(); onDrop(''); }}
          style={{ marginBottom: 20, padding: 12, border: `1px dashed ${C.ink15}`, borderRadius: 10, background: 'rgba(33,57,44,0.02)' }}
        >
          <div className="eyebrow eyebrow-sm" style={{ opacity: 0.7, marginBottom: unplaced.length ? 10 : 0 }}>Sin asignar · {unplaced.length}</div>
          {unplaced.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8 }}>
              {unplaced.map((dog) => (
                <RoomDogCard
                  key={dog._key}
                  dog={dog}
                  ov={board[dog._key]}
                  placed={false}
                  selected={selected === dog._key}
                  onTap={() => setSelected((c) => (c === dog._key ? null : dog._key))}
                  onUnassign={() => {}}
                  onSaveFeed={(slot, val) => saveFeed(dog._key, slot, val)}
                  setInteracting={setInteracting}
                  onDragStart={() => { setDragId(dog._key); setInteracting(true); }}
                  onDragEnd={() => { setDragId(null); setInteracting(false); }}
                />
              ))}
            </div>
          )}
        </div>

        {dogs.length === 0 ? (
          <div style={{ padding: 28, background: 'rgba(33,57,44,0.04)', borderRadius: 12, opacity: 0.65, fontSize: 14, textAlign: 'center' }}>
            No hay perros en casa hoy.
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <RoomColumn title="Norte · 1–21" rooms={NORTE_ROOMS} byRoom={byRoom} selectionActive={!!selected} onRoomTap={onRoomTap} onDrop={onDrop} renderDog={renderDog} />
            <RoomColumn title="Sur · A–U" rooms={SUR_ROOMS} byRoom={byRoom} selectionActive={!!selected} onRoomTap={onRoomTap} onDrop={onDrop} renderDog={renderDog} />
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const isAdmin = route === '#admin';
  const isMgmtRoute = route.startsWith('#/management');
  const isMgmtLogin = route === '#/management/login';
  const [mgmtAuthed, setMgmtAuthed] = useState(() => checkMgmtAuth());
  useEffect(() => { setMgmtAuthed(checkMgmtAuth()); }, [route]);
  const [collapsed, setCollapsed] = useState(getInitialSidebarCollapsed);
  const isMobile = useIsMobile();
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => { setDrawerOpen(false); rememberOpsRoute(route); }, [route]);
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [meta, setMeta] = useState({ capacity: 42, lastUpdated: null });
  const [now, setNow] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [merged, setMerged] = useState([]);
  const [pending, setPending] = useState([]);
  const [hubspot, setHubspot] = useState([]);
  const [calendlyEvents, setCalendlyEvents] = useState([]);
  const [bridgeReservations, setBridgeReservations] = useState([]);
  // Historical reservations from the separate "2025" tab in the Mews sheet.
  // Mews only exports 12 months at a time, so 2025 lives in its own tab and is
  // pulled independently — it feeds ONLY the P&L 2025 view, never the
  // operational (current-year) views.
  const [bridge2025, setBridge2025] = useState([]);
  const [dogExtras, setDogExtras] = useState({});
  const [roomBoard, setRoomBoard] = useState({});
  const roomInteractingRef = useRef(false);
  const [seoData, setSeoData] = useState(null);
  const [fetchErrors, setFetchErrors] = useState({ hubspot: null, calendly: null, bridge: null, seo: null });

  /* ---- load config + cache ---- */
  const loadConfig = useCallback(async () => {
    try {
      const c = await storage.get(STORAGE_KEYS.config, true);
      if (c?.value) setConfig({ ...DEFAULT_CONFIG, ...JSON.parse(c.value) });
    } catch {}
    try {
      const m = await storage.get(STORAGE_KEYS.meta, true);
      if (m?.value) setMeta(JSON.parse(m.value));
    } catch {}
    try {
      const ca = await storage.get(STORAGE_KEYS.cache, true);
      if (ca?.value) {
        const cache = JSON.parse(ca.value);
        const rehydrated = (cache.merged || []).map((r) => ({
          ...r,
          arrival: r.arrival ? new Date(r.arrival) : null,
          departure: r.departure ? new Date(r.departure) : null,
          receivedAt: r.receivedAt ? new Date(r.receivedAt) : null,
        }));
        setMerged(rehydrated);
        setPending(cache.pending || []);
        const hubRehydrated = (cache.hubspot || []).map((h) => ({
          ...h,
          arrival: h.arrival ? new Date(h.arrival) : null,
          departure: h.departure ? new Date(h.departure) : null,
          submittedAt: h.submittedAt ? new Date(h.submittedAt) : null,
        }));
        setHubspot(hubRehydrated);
        const calRehydrated = (cache.calendly || []).map((e) => ({
          ...e,
          time: e.time ? new Date(e.time) : null,
          receivedAt: e.receivedAt ? new Date(e.receivedAt) : null,
        }));
        setCalendlyEvents(calRehydrated);
        const bridgeRehydrated = (cache.bridge || []).map((r) => ({
          ...r,
          arrival: r.arrival ? new Date(r.arrival) : null,
          departure: r.departure ? new Date(r.departure) : null,
          created: r.created ? new Date(r.created) : null,
        }));
        setBridgeReservations(bridgeRehydrated);
        const bridge2025Rehydrated = (cache.bridge2025 || []).map((r) => ({
          ...r,
          arrival: r.arrival ? new Date(r.arrival) : null,
          departure: r.departure ? new Date(r.departure) : null,
          created: r.created ? new Date(r.created) : null,
        }));
        setBridge2025(bridge2025Rehydrated);
        if (cache.dogExtras && typeof cache.dogExtras === 'object') setDogExtras(cache.dogExtras);
        if (cache.roomBoard && typeof cache.roomBoard === 'object') setRoomBoard(cache.roomBoard);
        if (cache.seo && typeof cache.seo === 'object') setSeoData(cache.seo);
      }
    } catch {}
  }, []);

  /* ---- fetch + merge from sources ---- */
  // `full: false` (the 60s auto-refresh tick) skips the slow-changing sources —
  // the 2025 history and Search Console data — unless they were never loaded.
  const refresh = useCallback(async (cfg = config, { full = true } = {}) => {
    setRefreshing(true);
    const errors = { hubspot: null, calendly: null, bridge: null, seo: null };
    const withKey = (base, key, extra = '') =>
      `${base}${base.includes('?') ? '&' : '?'}key=${encodeURIComponent(key || '')}${extra}`;
    const fetchBridgeTab = async (sheet) => {
      const res = await fetch(withKey(cfg.bridgeUrl, cfg.bridgeKey, `&sheet=${sheet}`), { redirect: 'follow' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data?.error) throw new Error(`Apps Script: ${data.error}`);
      if (!Array.isArray(data?.rows)) throw new Error('Respuesta sin rows');
      return data.rows.map(parseBridgeRow);
    };
    const want2025 = cfg.bridgeUrl && (full || bridge2025.length === 0);
    const wantSeo = cfg.seoUrl && (full || !seoData);

    // Every source is an independent Apps Script call, so fire them all at
    // once — the refresh takes as long as the slowest one, not the sum.
    const [hubspotR, calendlyR, bridgeR, bridge2025R, seoR, extrasR, roomR] = await Promise.allSettled([
      cfg.hubspotUrl ? fetchSheet(cfg.hubspotUrl, cfg.hubspotKey).then((raw) => raw.map(parseHubSpotRow)) : null,
      cfg.calendlyUrl ? fetchSheet(cfg.calendlyUrl, cfg.calendlyKey).then((raw) => raw.map(parseCalendlyRow)) : null,
      cfg.bridgeUrl ? fetchBridgeTab('reservations') : null,
      // Historical 2025 reservations — same bridge, separate "2025" tab.
      want2025 ? fetchBridgeTab('2025') : null,
      wantSeo
        ? fetch(withKey(cfg.seoUrl, cfg.seoKey), { redirect: 'follow' }).then(async (res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (data?.error) throw new Error(`Apps Script: ${data.error}`);
            if (!data?.summary) throw new Error('Respuesta sin summary');
            return data;
          })
        : null,
      cfg.hubspotUrl ? fetchDogExtras(cfg.hubspotUrl, cfg.hubspotKey) : null,
      cfg.hubspotUrl ? fetchRoomBoard(cfg.hubspotUrl, cfg.hubspotKey) : null,
    ]);
    const ok = (r) => (r.status === 'fulfilled' ? r.value : null);
    const fail = (r) => (r.status === 'rejected' ? r.reason?.message || String(r.reason) : null);

    const hubspotRows = ok(hubspotR) || [];
    const calendlyRows = ok(calendlyR) || [];
    const bridgeRows = ok(bridgeR) || [];
    errors.hubspot = fail(hubspotR);
    errors.calendly = fail(calendlyR);
    errors.bridge = fail(bridgeR);
    // 2025 / dog_extras / room_board failures must never block current data —
    // they swallow their own errors and we keep whatever we already have.
    const bridge2025Rows = ok(bridge2025R) || [];
    const seoPayload = ok(seoR);
    // A skipped SEO fetch keeps the previous error state instead of clearing it.
    errors.seo = wantSeo ? fail(seoR) : undefined;
    const dogExtrasMap = ok(extrasR);
    const roomBoardMap = ok(roomR);

    // The Bridge (vista mensual) is the sole reservation source. Operational
    // views use active reservations only (cancellations excluded); the raw
    // bridgeRows still feed the monthly/management views via their own filter.
    const activeBridge = bridgeRows.filter((r) => BRIDGE_VALID_STATUS.has(r.status));
    const { merged: mergedRows, pending: pendingRows } = mergeReservations(activeBridge, hubspotRows);
    setMerged(mergedRows);
    setPending(pendingRows);
    setHubspot(hubspotRows);
    setCalendlyEvents(calendlyRows);
    setBridgeReservations(bridgeRows);
    // Only overwrite when the 2025 pull actually returned rows, so a transient
    // fetch failure doesn't blank an already-loaded historical P&L.
    if (bridge2025Rows.length > 0) setBridge2025(bridge2025Rows);
    if (seoPayload) setSeoData(seoPayload);
    if (dogExtrasMap) setDogExtras(dogExtrasMap);
    if (roomBoardMap && !roomInteractingRef.current) setRoomBoard(roomBoardMap);
    setFetchErrors((prev) => ({ ...errors, seo: errors.seo === undefined ? prev.seo : errors.seo }));

    // Save to cache for resilience
    if (mergedRows.length > 0 || pendingRows.length > 0 || hubspotRows.length > 0 || calendlyRows.length > 0 || bridgeRows.length > 0 || seoPayload) {
      const cache = {
        merged: mergedRows.map((r) => ({
          ...r,
          arrival: r.arrival?.toISOString() || null,
          departure: r.departure?.toISOString() || null,
          receivedAt: r.receivedAt?.toISOString() || null,
          _hubspot: undefined,
        })),
        pending: pendingRows.map((p) => ({ guest: p.guest, pet: p.pet, arrival: p.arrival?.toISOString(), email: p.email })),
        hubspot: hubspotRows.map((h) => ({
          ...h,
          arrival: h.arrival?.toISOString() || null,
          departure: h.departure?.toISOString() || null,
          submittedAt: h.submittedAt?.toISOString() || null,
        })),
        calendly: calendlyRows.map((e) => ({
          ...e,
          time: e.time?.toISOString() || null,
          receivedAt: e.receivedAt?.toISOString() || null,
        })),
        bridge: bridgeRows.map((r) => ({
          ...r,
          arrival: r.arrival?.toISOString() || null,
          departure: r.departure?.toISOString() || null,
          created: r.created?.toISOString() || null,
        })),
        bridge2025: (bridge2025Rows.length > 0 ? bridge2025Rows : bridge2025).map((r) => ({
          ...r,
          arrival: r.arrival?.toISOString() || null,
          departure: r.departure?.toISOString() || null,
          created: r.created?.toISOString() || null,
        })),
        seo: seoPayload || seoData,
        dogExtras: dogExtrasMap || dogExtras,
        roomBoard: roomBoardMap || roomBoard,
      };
      try {
        await storage.set(STORAGE_KEYS.cache, JSON.stringify(cache), true);
      } catch {}
      const newMeta = { ...meta, lastUpdated: new Date().toISOString() };
      try {
        await storage.set(STORAGE_KEYS.meta, JSON.stringify(newMeta), true);
      } catch {}
      setMeta(newMeta);
    }

    setTimeout(() => setRefreshing(false), 500);
  }, [config, meta, dogExtras, roomBoard, bridge2025, seoData]);

  useEffect(() => {
    (async () => {
      await loadConfig();
      setLoading(false);
    })();
  }, [loadConfig]);

  // Initial fetch after config loads
  const didInitialFetch = useRef(false);
  useEffect(() => {
    if (loading || didInitialFetch.current) return;
    if (config.hubspotUrl || config.calendlyUrl || config.bridgeUrl || config.seoUrl) {
      didInitialFetch.current = true;
      refresh(config);
    }
  }, [loading, config, refresh]);

  // Auto-refresh every 60s on any non-admin route (only if any source is configured)
  useEffect(() => {
    if (isAdmin) return;
    if (!config.hubspotUrl && !config.calendlyUrl && !config.bridgeUrl) return;
    // Skip the tick while staff are mid-move/edit on the room board so an
    // in-flight optimistic change isn't clobbered by server state.
    const id = setInterval(() => { if (!roomInteractingRef.current) refresh(config, { full: false }); }, 60000);
    return () => clearInterval(id);
  }, [isAdmin, config, refresh]);

  // Live clock
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // Optimistically update local state and write the full {comments, photo} to
  // the bridge (sending both so one field never blanks the other). The write
  // is fire-and-forget; the next refresh reconciles if it fails.
  const saveDogExtra = useCallback((dogId, patch) => {
    if (!dogId) return;
    setDogExtras((prev) => {
      const current = prev[dogId] || { comments: '', photo: '' };
      const next = { ...current, ...patch };
      saveDogExtras(config.hubspotUrl, config.hubspotKey, dogId, {
        comments: next.comments || '',
        photo: next.photo || '',
      }).catch(() => { /* fire-and-forget; reconciled on next refresh */ });
      return { ...prev, [dogId]: next };
    });
  }, [config.hubspotUrl, config.hubspotKey]);

  // Room board: optimistic local update + partial write. Only the changed
  // fields go to the sheet (a room move never blanks a feed override).
  const saveRoomEntry = useCallback((reservation, patch) => {
    if (!reservation) return;
    setRoomBoard((prev) => {
      const next = { ...(prev[reservation] || {}), ...patch };
      saveRoomBoard(config.hubspotUrl, config.hubspotKey, reservation, patch)
        .catch(() => { /* fire-and-forget; reconciled on next refresh */ });
      return { ...prev, [reservation]: next };
    });
  }, [config.hubspotUrl, config.hubspotKey]);

  const switchMode = (m) => navigate(m === 'admin' ? '#admin' : '#/dashboard');

  const toggleSidebar = () => {
    setCollapsed((c) => {
      const next = !c;
      try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next)); } catch {}
      return next;
    });
  };

  const saveConfig = async (newCfg) => {
    setConfig(newCfg);
    await storage.set(STORAGE_KEYS.config, JSON.stringify(newCfg), true);
  };
  const saveCapacity = async (val) => {
    const newMeta = { ...meta, capacity: val };
    await storage.set(STORAGE_KEYS.meta, JSON.stringify(newMeta), true);
    setMeta(newMeta);
  };

  const loadDemo = async () => {
    setMerged(DEMO_DATA);
    setPending(Array.from({ length: DEMO_PENDING }, (_, i) => ({
      guest: `Demo ${i + 1}`, pet: `Pet ${i + 1}`, arrival: offsetDate(i + 3, 10), email: `demo${i}@example.com`,
    })));
    setCalendlyEvents(DEMO_CALENDLY);
    setBridgeReservations(buildDemoBridge());
    setRoomBoard(DEMO_ROOM_BOARD);
    setSeoData(DEMO_SEO);
    const newMeta = { ...meta, lastUpdated: new Date().toISOString() };
    await storage.set(STORAGE_KEYS.meta, JSON.stringify(newMeta), true);
    setMeta(newMeta);
  };

  const clearCache = async () => {
    setMerged([]);
    setPending([]);
    setCalendlyEvents([]);
    setBridgeReservations([]);
    setSeoData(null);
    setFetchErrors({ hubspot: null, calendly: null, bridge: null, seo: null });
    await storage.delete(STORAGE_KEYS.cache, true);
  };

  if (loading) {
    return (
      <div className="doggos-app" style={{ minHeight: '100vh', position: 'relative' }}>
        <style>{STYLES}</style>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
          <span className="display" style={{ fontSize: 32, color: C.ink, opacity: 0.5 }}>cargando…</span>
        </div>
      </div>
    );
  }

  if (isAdmin) {
    return (
      <div className="doggos-app" style={{ minHeight: '100vh', position: 'relative' }}>
        <style>{STYLES}</style>
        <AdminView
          config={config}
          meta={meta}
          merged={merged}
          pending={pending}
          calendlyEvents={calendlyEvents}
          bridgeReservations={bridgeReservations}
          seoData={seoData}
          fetchErrors={fetchErrors}
          refreshing={refreshing}
          onSaveConfig={saveConfig}
          onSaveCapacity={saveCapacity}
          onRefresh={() => refresh(config)}
          onLoadDemo={loadDemo}
          onClearCache={clearCache}
          onSwitchMode={switchMode}
        />
      </div>
    );
  }

  const isConfigured = !!(config.hubspotUrl || config.calendlyUrl || config.bridgeUrl);
  const sidebarWidth = collapsed ? 64 : 220;

  // Management login page renders without the regular sidebar.
  if (isMgmtLogin) {
    return (
      <div className="doggos-app" style={{ minHeight: '100vh' }}>
        <style>{STYLES}</style>
        <ManagementLogin onSuccess={() => { setMgmtAuthed(true); navigate('#/management'); }} />
      </div>
    );
  }
  // Management routes require auth; otherwise redirect to login.
  if (isMgmtRoute && !mgmtAuthed) {
    return (
      <div className="doggos-app" style={{ minHeight: '100vh' }}>
        <style>{STYLES}</style>
        <ManagementLogin onSuccess={() => { setMgmtAuthed(true); navigate('#/management'); }} />
      </div>
    );
  }

  let routeBody;
  if (isPmsRoute(route)) {
    routeBody = (
      <Suspense fallback={<div style={{ padding: 32 }}>Cargando PMS…</div>}>
        <PmsApp route={route} />
      </Suspense>
    );
  } else if (isMgmtRoute) {
    routeBody = (
      <ManagementRouter
        route={route}
        reservations={bridgeReservations}
        reservations2025={bridge2025}
        capacity={meta.capacity}
        now={now}
        seoData={seoData}
        seoError={fetchErrors.seo}
        hubspotUrl={config.hubspotUrl}
        hubspotKey={config.hubspotKey}
      />
    );
  } else if (route === '#/clients' || route.startsWith('#/clients/')) {
    routeBody = (
      <ClientsView
        hubspot={hubspot}
        merged={merged}
        pending={pending}
        dogExtras={dogExtras}
        onSaveExtra={saveDogExtra}
        focusId={clientFocusFromRoute(route)}
      />
    );
  } else {
    switch (route) {
      case '#/arrivals/today':
        routeBody = <ArrivalsTodayView merged={merged} />;
        break;
      case '#/departures/today':
        routeBody = <DeparturesTodayView merged={merged} />;
        break;
      case '#/inhouse':
        routeBody = <InHouseView merged={merged} />;
        break;
      case '#/habitaciones':
        routeBody = <RoomsView merged={merged} roomBoard={roomBoard} onSaveRoom={saveRoomEntry} onInteractingChange={(v) => { roomInteractingRef.current = v; }} />;
        break;
      case '#/mensual':
        routeBody = <MonthlyView reservations={bridgeReservations} capacity={meta.capacity} now={now} error={fetchErrors.bridge} configured={!!config.bridgeUrl} hubspotUrl={config.hubspotUrl} hubspotKey={config.hubspotKey} />;
        break;
      case '#/horario':
        routeBody = (
          <TeamSchedule
            reservations={bridgeReservations}
            capacity={meta.capacity}
            now={now}
            hubspotUrl={config.hubspotUrl}
            hubspotKey={config.hubspotKey}
            bridgeError={fetchErrors.bridge}
          />
        );
        break;
      case '#/transports':
        routeBody = <TransportsView merged={merged} now={now} />;
        break;
      case '#/guarderia':
        routeBody = <GuarderiaView merged={merged} now={now} />;
        break;
      case '#/grooming':
        routeBody = <GroomingView merged={merged} />;
        break;
      case '#/dashboard':
      default:
        routeBody = (
          <KioskView
            merged={merged}
            pending={pending}
            calendlyEvents={calendlyEvents}
            meta={meta}
            now={now}
            refreshing={refreshing}
            fetchErrors={fetchErrors}
            isConfigured={isConfigured}
            onSwitchMode={switchMode}
          />
        );
    }
  }

  const handleLogout = () => {
    clearMgmtAuth();
    setMgmtAuthed(false);
    navigate('#/dashboard');
  };

  if (isMobile) {
    return (
      <div className="doggos-app" style={{ minHeight: '100vh', position: 'relative' }}>
        <style>{STYLES}</style>
        <MobileTopBar onMenu={() => setDrawerOpen(true)} isManagement={isMgmtRoute && mgmtAuthed} />
        <MobileDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          route={route}
          isManagement={isMgmtRoute && mgmtAuthed}
          onLogout={handleLogout}
        />
        <div style={{ paddingTop: MOBILE_TOPBAR_H, minHeight: '100vh', position: 'relative' }}>
          {routeBody}
        </div>
      </div>
    );
  }

  return (
    <div className="doggos-app" style={{ minHeight: '100vh', position: 'relative' }}>
      <style>{STYLES}</style>
      <Sidebar
        route={route}
        collapsed={collapsed}
        onToggle={toggleSidebar}
        isManagement={isMgmtRoute && mgmtAuthed}
        onLogout={handleLogout}
      />
      <div style={{ paddingLeft: sidebarWidth, transition: 'padding-left 200ms ease', minHeight: '100vh', position: 'relative' }}>
        {routeBody}
      </div>
    </div>
  );
}

/* ============================================================
   KIOSK VIEW
   ============================================================ */

function KioskView({ merged, pending, calendlyEvents, meta, now, refreshing, fetchErrors, isConfigured, onSwitchMode }) {
  const isMobile = useIsMobile();
  const today = todayKey();
  const tomorrow = useMemo(() => {
    const d = new Date(); d.setDate(d.getDate() + 1);
    return dateKey(d);
  }, [now]);

  const arrivalsToday = useMemo(() =>
    merged
      .filter((r) => dateKey(r.arrival) === today)
      .sort((a, b) => (a.arrival?.getTime() || 0) - (b.arrival?.getTime() || 0)),
    [merged, today]
  );

  const arrivalsTomorrow = useMemo(() =>
    merged
      .filter((r) => dateKey(r.arrival) === tomorrow)
      .sort((a, b) => (a.arrival?.getTime() || 0) - (b.arrival?.getTime() || 0)),
    [merged, tomorrow]
  );

  const departuresToday = useMemo(() =>
    merged
      .filter((r) => dateKey(r.departure) === today)
      .sort((a, b) => (a.departure?.getTime() || 0) - (b.departure?.getTime() || 0)),
    [merged, today]
  );

  const departuresTomorrow = useMemo(() =>
    merged
      .filter((r) => dateKey(r.departure) === tomorrow)
      .sort((a, b) => (a.departure?.getTime() || 0) - (b.departure?.getTime() || 0)),
    [merged, tomorrow]
  );

  const inHouse = useMemo(() => {
    const t = new Date();
    return merged.filter((r) => r.arrival && r.departure && r.arrival <= t && r.departure >= t);
  }, [merged]);

  const allActive = useMemo(() => {
    const ids = new Set();
    const list = [];
    [...arrivalsToday, ...inHouse, ...departuresToday].forEach((r) => {
      if (!ids.has(r.id)) { ids.add(r.id); list.push(r); }
    });
    return list;
  }, [arrivalsToday, inHouse, departuresToday]);

  const alertsList = useMemo(() => {
    const out = [];
    allActive.forEach((r) => {
      const flags = detectAlerts(r);
      if (flags.length > 0) out.push({ res: r, flags });
    });
    // order dogs by their highest-priority alert (flags already sorted within detectAlerts)
    out.sort((a, b) => ALERT_STYLES[a.flags[0].type].priority - ALERT_STYLES[b.flags[0].type].priority);
    return out;
  }, [allActive]);

  const occupancyPct = meta.capacity > 0 ? (inHouse.length / meta.capacity) * 100 : 0;

  // Calendly upcoming events (today + tomorrow)
  const upcomingEvents = useMemo(() => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(); end.setDate(end.getDate() + 2); end.setHours(0, 0, 0, 0);
    return calendlyEvents
      .filter((e) => e.time && e.time >= start && e.time < end)
      .sort((a, b) => a.time.getTime() - b.time.getTime());
  }, [calendlyEvents]);
  const eventsTodayCount = useMemo(
    () => upcomingEvents.filter((e) => dateKey(e.time) === today).length,
    [upcomingEvents, today]
  );

  const dateLabel = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const timeLabel = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const secLabel = pad2(now.getSeconds());
  const lastUpdatedLabel = meta.lastUpdated
    ? `actualizado ${new Date(meta.lastUpdated).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
    : 'sin datos';
  const hasAnyError = !!(fetchErrors.bridge || fetchErrors.hubspot);
  const isEmpty = !isConfigured && merged.length === 0;

  return (
    <div style={{ position: 'relative', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PeakTL height={60} />
      <PeakTR height={60} />

      <header style={{ position: 'relative', zIndex: 5, padding: isMobile ? '16px 16px 0' : '24px 32px 0', display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: isMobile ? 'stretch' : 'flex-start', gap: isMobile ? 12 : 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <MountainMark size={isMobile ? 26 : 32} color={C.ink} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Wordmark size={isMobile ? 26 : 32} />
            <span className="eyebrow eyebrow-sm" style={{ opacity: 0.7 }}>Operaciones · Ullastrell</span>
          </div>
        </div>

        <div style={{ textAlign: 'center', flex: 1 }}>
          <div style={{ display: 'inline-flex', alignItems: 'baseline', gap: 4 }}>
            <span className="display tabular" style={{ fontSize: isMobile ? 40 : 56, color: C.ink }}>{timeLabel}</span>
            <span className="display tabular" style={{ fontSize: isMobile ? 22 : 28, color: C.ink, opacity: 0.45 }}>:{secLabel}</span>
          </div>
          <div className="eyebrow" style={{ opacity: 0.55, marginTop: 2 }}>{cap(dateLabel)}</div>
        </div>

        <div style={{ textAlign: isMobile ? 'left' : 'right', display: 'flex', flexDirection: isMobile ? 'row' : 'column', justifyContent: isMobile ? 'space-between' : 'flex-start', gap: 6, alignItems: isMobile ? 'center' : 'flex-end' }}>
          <span className="eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span className="dot pulse" style={{ background: hasAnyError ? C.brick : (refreshing ? C.amarillo : C.ocre) }} />
            <span style={{ opacity: 0.7 }}>{hasAnyError ? 'error de origen' : lastUpdatedLabel}</span>
          </span>
          <button
            onClick={() => onSwitchMode('admin')}
            className="eyebrow eyebrow-sm"
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: C.ink, opacity: 0.4, padding: 0 }}
            aria-label="Admin"
          >
            ⚙ admin
          </button>
        </div>
      </header>

      {/* Hero KPI band */}
      <section style={{ position: 'relative', margin: isMobile ? '16px 16px 0' : '20px 32px 0', borderRadius: 20, background: C.ink, color: C.cream, padding: isMobile ? '20px 20px 18px' : '28px 32px 24px', overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(5, 1fr)', gap: isMobile ? 18 : 28, position: 'relative', zIndex: 2 }}>
          <Stat label="En casa" value={`${inHouse.length}/${meta.capacity}`} sub={pct(occupancyPct)} />
          <Stat label="Llegadas hoy" value={String(arrivalsToday.length)} sub={arrivalsToday.length === 1 ? 'reserva' : 'reservas'} onClick={() => navigate('#/arrivals/today')} />
          <Stat label="Salidas hoy" value={String(departuresToday.length)} sub={departuresToday.length === 1 ? 'reserva' : 'reservas'} onClick={() => navigate('#/departures/today')} />
          <Stat label="Alertas activas" value={String(alertsList.length)} sub={alertsList.length === 1 ? 'activa' : 'activas'} />
          <Stat label="Por confirmar" value={String(pending.length)} sub="forms sin reserva" valueColor={pending.length > 0 ? C.celeste : C.amarillo} />
        </div>
        <OccupancyCells inHouse={inHouse.length} capacity={meta.capacity} />
      </section>

      {/* 7-day occupancy forecast */}
      <OccupancyForecast merged={merged} capacity={meta.capacity} now={now} />

      {/* Calendly strip — today + tomorrow */}
      <CalendlyStrip events={upcomingEvents} todayCount={eventsTodayCount} />

      {/* Four columns */}
      <main style={{ flex: 1, padding: isMobile ? '16px 16px 60px' : '20px 32px 100px', display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(4, 1fr)', gap: 16, minHeight: 0 }}>
        <TabbedColumn
          eyebrow="Check-in"
          tabs={[
            {
              key: 'today',
              label: 'Hoy',
              title: 'Llegadas hoy',
              count: arrivalsToday.length,
              content: arrivalsToday.length === 0
                ? <Empty>Sin llegadas previstas hoy</Empty>
                : arrivalsToday.map((r) => <GuestRow key={r.id} r={r} time={r.arrival} variant="arrival" />),
            },
            {
              key: 'tomorrow',
              label: 'Mañana',
              title: 'Llegadas mañana',
              count: arrivalsTomorrow.length,
              content: arrivalsTomorrow.length === 0
                ? <Empty>Sin llegadas previstas mañana</Empty>
                : arrivalsTomorrow.map((r) => <GuestRow key={r.id} r={r} time={r.arrival} variant="arrival" />),
            },
          ]}
        />

        <TabbedColumn
          eyebrow="Check-out"
          tabs={[
            {
              key: 'today',
              label: 'Hoy',
              title: 'Salidas hoy',
              count: departuresToday.length,
              content: departuresToday.length === 0
                ? <Empty>Sin salidas previstas hoy</Empty>
                : departuresToday.map((r) => <GuestRow key={r.id} r={r} time={r.departure} variant="departure" />),
            },
            {
              key: 'tomorrow',
              label: 'Mañana',
              title: 'Salidas mañana',
              count: departuresTomorrow.length,
              content: departuresTomorrow.length === 0
                ? <Empty>Sin salidas previstas mañana</Empty>
                : departuresTomorrow.map((r) => <GuestRow key={r.id} r={r} time={r.departure} variant="departure" />),
            },
          ]}
        />

        <Column title="In-House" eyebrow="Durmiendo" count={inHouse.length}>
          {inHouse.length === 0
            ? <Empty>Nadie alojado ahora mismo</Empty>
            : [...inHouse]
                .sort((a, b) => (a.departure?.getTime() || 0) - (b.departure?.getTime() || 0))
                .map((r) => <GuestRow key={r.id} r={r} time={r.departure} variant="inhouse" />)}
        </Column>

        <Column title="Alertas activas" eyebrow="Atención" count={alertsList.length}>
          {alertsList.length === 0
            ? <Empty>Sin alertas operativas</Empty>
            : alertsList.map((a) => <AlertRow key={a.res.id} res={a.res} flags={a.flags} />)}
        </Column>
      </main>

      <Range fill={C.ink} height={70} />

      {isEmpty && (
        <div className="empty-overlay">
          <div className="empty-card">
            <MountainMark size={42} color={C.ink} />
            <div className="display" style={{ fontSize: 32, marginTop: 16, marginBottom: 12 }}>
              Configura los orígenes.
            </div>
            <p style={{ fontSize: 15, opacity: 0.75, marginBottom: 24 }}>
              Pega las URLs de tus dos Apps Scripts (Mews y HubSpot) en el panel admin para empezar.
              También puedes cargar datos demo para ver el panel funcionando.
            </p>
            <button onClick={() => onSwitchMode('admin')} className="btn">
              Ir al admin
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ----------------------- kiosk subcomponents ----------------------- */

function Stat({ label, value, sub, valueColor, onClick }) {
  const baseStyle = { display: 'flex', flexDirection: 'column', gap: 4 };
  const interactiveStyle = onClick ? {
    background: 'transparent', border: 'none', padding: 0,
    color: 'inherit', font: 'inherit', textAlign: 'left',
    cursor: 'pointer',
  } : {};
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={onClick ? 'stat-clickable' : undefined} style={{ ...baseStyle, ...interactiveStyle }}>
      <span className="eyebrow eyebrow-sm" style={{ color: C.celeste, opacity: 0.85 }}>{label}</span>
      <span className="display tabular" style={{ fontSize: 40, lineHeight: 1, color: valueColor || C.amarillo }}>{value}</span>
      <span style={{ fontSize: 11, opacity: 0.65, fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase' }}>{sub}</span>
    </Tag>
  );
}

function OccupancyCells({ inHouse, capacity }) {
  const filled = Math.min(capacity, inHouse);
  const cells = Array.from({ length: capacity }, (_, i) => i < filled);
  return (
    <div style={{ marginTop: 20, display: 'flex', gap: 3 }}>
      {cells.map((on, i) => (
        <div key={i} style={{
          flex: 1, height: 8, borderRadius: 2,
          background: on ? C.amarillo : 'rgba(234,232,221,0.18)',
        }}/>
      ))}
    </div>
  );
}

function OccupancyForecast({ merged, capacity, now }) {
  const isMobile = useIsMobile();
  const days = useMemo(() => {
    const start = new Date(now); start.setHours(0, 0, 0, 0);
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d0 = new Date(start); d0.setDate(start.getDate() + i);
      const d1 = new Date(d0);    d1.setDate(d0.getDate() + 1);
      const k = dateKey(d0);
      let arrivals = 0, departures = 0, stayovers = 0;
      merged.forEach((r) => {
        const aK = dateKey(r.arrival);
        const dK = dateKey(r.departure);
        if (aK === k) arrivals++;
        if (dK === k) departures++;
        if (r.arrival && r.departure && r.arrival < d0 && r.departure >= d1) stayovers++;
      });
      const customers = arrivals + stayovers;
      out.push({ date: d0, arrivals, departures, stayovers, customers });
    }
    return out;
  }, [merged, now]);

  const cap = Math.max(capacity || 0, 1);
  const maxCustomers = Math.max(cap, ...days.map((d) => d.customers));
  const maxArrivals = Math.max(1, ...days.map((d) => d.arrivals), ...days.map((d) => d.departures));

  // chart geometry
  const W = 100, H = 36; // viewBox in % units (we use preserveAspectRatio="none")
  const xOf = (i) => (i / (days.length - 1)) * W;

  const occPts = days.map((d, i) => [xOf(i), H - (Math.min(d.customers, cap) / cap) * H]);
  const arrPts = days.map((d, i) => [xOf(i), H - (d.arrivals / maxArrivals) * H]);

  const smoothPath = (pts) => {
    if (pts.length < 2) return '';
    let p = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const cx = (x0 + x1) / 2;
      p += ` C ${cx} ${y0}, ${cx} ${y1}, ${x1} ${y1}`;
    }
    return p;
  };

  const occPath = smoothPath(occPts);
  const occArea = `${occPath} L ${W} ${H} L 0 ${H} Z`;
  const arrPath = smoothPath(arrPts);

  const todayK = todayKey();

  return (
    <section style={{ margin: isMobile ? '14px 16px 0' : '14px 32px 0', padding: '14px 18px 16px', borderRadius: 16, border: `1.5px solid ${C.ink}`, background: C.cream }}>
      <header style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="eyebrow eyebrow-sm" style={{ opacity: 0.6 }}>Ocupación · próximos 7 días</span>
          <h3 className="display" style={{ fontSize: 22, lineHeight: 1 }}>Previsión semanal</h3>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span className="eyebrow eyebrow-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 14, height: 3, background: C.ink, borderRadius: 2 }} />
            Huéspedes
          </span>
          <span className="eyebrow eyebrow-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 14, height: 3, background: C.celeste, borderRadius: 2 }} />
            Llegadas
          </span>
          <span className="pastilla outline tabular eyebrow-sm">cap {cap}</span>
        </div>
      </header>

      <div style={{ position: 'relative', height: 120, marginBottom: 10 }}>
        {/* gridlines */}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', pointerEvents: 'none' }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} style={{ height: 1, background: C.ink15 }} />
          ))}
        </div>
        {/* axis labels (left = customers, right = arrivals/departures) */}
        <div style={{ position: 'absolute', left: -2, top: -6, bottom: -6, width: 28, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'flex-start', fontSize: 9, fontWeight: 700, letterSpacing: '0.12em', color: C.ink, opacity: 0.5 }}>
          <span>{maxCustomers}</span>
          <span>{Math.round(maxCustomers / 2)}</span>
          <span>0</span>
        </div>
        <div style={{ position: 'absolute', right: -2, top: -6, bottom: -6, width: 24, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'flex-end', fontSize: 9, fontWeight: 700, letterSpacing: '0.12em', color: C.celeste, opacity: 0.85 }}>
          <span>{maxArrivals}</span>
          <span>{Math.round(maxArrivals / 2)}</span>
          <span>0</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ position: 'absolute', left: 30, right: 28, top: 0, bottom: 0, width: 'calc(100% - 58px)', height: '100%', overflow: 'visible' }}>
          {/* arrival bars */}
          {days.map((d, i) => {
            const h = (d.arrivals / maxArrivals) * H;
            const w = 1.2;
            return (
              <rect
                key={`bar-${i}`}
                x={xOf(i) - w / 2} y={H - h}
                width={w} height={h}
                fill={C.ink} opacity={0.35}
              />
            );
          })}
          {/* occupancy area + line */}
          <path d={occArea} fill={C.ink} opacity={0.08} />
          <path d={occPath} fill="none" stroke={C.ink} strokeWidth="0.7" vectorEffect="non-scaling-stroke" />
          {/* arrivals line */}
          <path d={arrPath} fill="none" stroke={C.celeste} strokeWidth="0.7" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
          {/* dots */}
          {occPts.map(([x, y], i) => (
            <circle key={`o-${i}`} cx={x} cy={y} r="0.9" fill={C.ink} vectorEffect="non-scaling-stroke" />
          ))}
          {arrPts.map(([x, y], i) => (
            <circle key={`a-${i}`} cx={x} cy={y} r="0.7" fill={C.celeste} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      </div>

      {/* day headers */}
      <div style={{ display: 'grid', gridTemplateColumns: `90px repeat(${days.length}, 1fr)`, alignItems: 'center', gap: 4 }}>
        <span />
        {days.map((d, i) => {
          const isToday = dateKey(d.date) === todayK;
          const wd = d.date.toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '');
          const dm = `${d.date.getDate()}/${d.date.getMonth() + 1}`;
          return (
            <div key={`hd-${i}`} style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 1 }}>
              <span className="eyebrow eyebrow-sm" style={{ opacity: isToday ? 1 : 0.55, color: isToday ? C.ink : C.ink, fontSize: 9 }}>
                {wd}
              </span>
              <span className="tabular" style={{ fontSize: 11, fontWeight: isToday ? 700 : 400, opacity: isToday ? 1 : 0.7 }}>
                {dm}
              </span>
            </div>
          );
        })}

        {[
          { label: 'Llegadas', key: 'arrivals', color: C.celeste },
          { label: 'Salidas', key: 'departures', color: C.ocre },
          { label: 'Estancias', key: 'stayovers', color: C.ink, dim: true },
          { label: 'Huéspedes', key: 'customers', color: C.ink, bold: true },
        ].map((row) => (
          <FragmentRow key={row.key} row={row} days={days} todayK={todayK} />
        ))}
      </div>
    </section>
  );
}

function FragmentRow({ row, days, todayK }) {
  return (
    <>
      <span className="eyebrow eyebrow-sm" style={{ opacity: 0.6, fontSize: 10 }}>{row.label}</span>
      {days.map((d, i) => {
        const isToday = dateKey(d.date) === todayK;
        const v = d[row.key];
        return (
          <span
            key={`${row.key}-${i}`}
            className="tabular"
            style={{
              textAlign: 'center',
              fontSize: 13,
              fontWeight: row.bold ? 700 : 400,
              color: v === 0 ? C.ink : row.color,
              opacity: row.dim && v === 0 ? 0.3 : v === 0 ? 0.35 : 1,
              padding: '4px 0',
              borderRadius: 6,
              background: isToday ? 'rgba(33,57,44,0.06)' : 'transparent',
            }}
          >
            {v}
          </span>
        );
      })}
    </>
  );
}

function CalendlyStrip({ events, todayCount }) {
  const tomorrowCount = events.length - todayCount;
  const MAX_VISIBLE = 5;
  const visible = events.slice(0, MAX_VISIBLE);
  const overflow = events.length - visible.length;

  return (
    <section style={{ margin: '14px 32px 0', padding: '12px 16px', borderRadius: 16, border: `1.5px solid ${C.ink}`, background: C.cream, display: 'flex', alignItems: 'center', gap: 14, minHeight: 76 }}>
      <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 2, paddingRight: 14, borderRight: `1px solid ${C.ink15}` }}>
        <span className="eyebrow eyebrow-sm" style={{ opacity: 0.6 }}>Próximas citas</span>
        <span className="display tabular" style={{ fontSize: 22, lineHeight: 1 }}>
          {todayCount}
          <span style={{ opacity: 0.4, fontSize: 16 }}> hoy</span>
          {tomorrowCount > 0 && (
            <>
              <span style={{ opacity: 0.4, fontSize: 16 }}> · </span>
              {tomorrowCount}
              <span style={{ opacity: 0.4, fontSize: 16 }}> mañ</span>
            </>
          )}
        </span>
      </div>

      <div style={{ flex: 1, display: 'flex', gap: 8, overflow: 'hidden' }}>
        {visible.length === 0 ? (
          <span className="eyebrow eyebrow-sm" style={{ opacity: 0.4, alignSelf: 'center' }}>
            Sin citas hoy ni mañana
          </span>
        ) : (
          visible.map((e) => <CalendlyCard key={e.id} event={e} />)
        )}
      </div>

      {overflow > 0 && (
        <span className="pastilla outline tabular eyebrow-sm" style={{ flexShrink: 0 }}>
          +{overflow} más
        </span>
      )}
    </section>
  );
}

function CalendlyCard({ event }) {
  const todayK = todayKey();
  const isToday = dateKey(event.time) === todayK;
  const t = event.time ? `${pad2(event.time.getHours())}:${pad2(event.time.getMinutes())}` : '--';
  const kindDef = CALENDLY_KINDS[event.kind] || CALENDLY_KINDS.other;
  const isVirtual = /meet|zoom|google|teams|virtual|online/i.test(event.location || '');

  return (
    <div className="fade-in" style={{
      flex: '1 1 0', minWidth: 0, maxWidth: 220,
      padding: '8px 12px', borderRadius: 12,
      border: `1.5px solid ${C.ink}`,
      background: isToday ? 'rgba(245, 245, 61, 0.12)' : C.cream,
      display: 'flex', flexDirection: 'column', gap: 3,
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 }}>
        <span className="eyebrow tabular" style={{ fontSize: 11 }}>
          {!isToday && <span style={{ opacity: 0.55, marginRight: 4 }}>MAÑ</span>}
          {t}
        </span>
        <span className={kindDef.pastilla} style={{ fontSize: 9, padding: '2px 7px' }}>
          {kindDef.label}
        </span>
      </div>
      <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {event.invitee || '—'}
      </div>
      <div className="eyebrow eyebrow-sm" style={{ opacity: 0.65, fontSize: 9, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 4 }}>
        <span className="dot" style={{ background: isVirtual ? C.celeste : C.amarillo, width: 5, height: 5 }} />
        {event.host || event.location || event.eventName}
      </div>
    </div>
  );
}

function Column({ title, eyebrow, count, children }) {
  return (
    <section className="tile" style={{ minHeight: 0 }}>
      <header style={{ padding: '14px 18px 12px', borderBottom: `1.5px solid ${C.ink}`, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="eyebrow eyebrow-sm" style={{ opacity: 0.6 }}>{eyebrow}</span>
          <h2 className="display" style={{ fontSize: 28, lineHeight: 1 }}>{title}</h2>
        </div>
        <span className="pastilla outline tabular">{count}</span>
      </header>
      <div style={{ flex: 1, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {children}
      </div>
    </section>
  );
}

function TabbedColumn({ eyebrow, tabs }) {
  const [activeKey, setActiveKey] = useState(tabs[0]?.key);
  const active = tabs.find((t) => t.key === activeKey) || tabs[0];
  return (
    <section className="tile" style={{ minHeight: 0 }}>
      <header style={{ padding: '14px 18px 12px', borderBottom: `1.5px solid ${C.ink}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="eyebrow eyebrow-sm" style={{ opacity: 0.6 }}>{eyebrow}</span>
            <h2 className="display" style={{ fontSize: 28, lineHeight: 1 }}>{active.title}</h2>
          </div>
          <span className="pastilla outline tabular">{active.count}</span>
        </div>
        <div style={{ display: 'inline-flex', alignSelf: 'flex-start', borderRadius: 999, border: `1.5px solid ${C.ink}`, padding: 2, gap: 2 }}>
          {tabs.map((t) => {
            const isActive = t.key === activeKey;
            return (
              <button
                key={t.key}
                onClick={() => setActiveKey(t.key)}
                className="eyebrow eyebrow-sm"
                style={{
                  border: 'none', cursor: 'pointer',
                  padding: '5px 12px', borderRadius: 999,
                  background: isActive ? C.ink : 'transparent',
                  color: isActive ? C.cream : C.ink,
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  fontSize: 10,
                  transition: 'background 160ms ease, color 160ms ease',
                }}
              >
                {t.label}
                <span className="tabular" style={{ opacity: 0.7, fontSize: 10 }}>{t.count}</span>
              </button>
            );
          })}
        </div>
      </header>
      <div style={{ flex: 1, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {active.content}
      </div>
    </section>
  );
}

function GuestRow({ r, time, variant }) {
  const flags = detectAlerts(r);
  const tint = topAlertTint(flags);
  const eyebrowLabel = (() => {
    if (!time) return '--';
    if (variant === 'inhouse') {
      return `Sale ${time.getDate()} ${time.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}`;
    }
    return `${pad2(time.getHours())}:${pad2(time.getMinutes())}`;
  })();
  const eyebrowIcon = variant === 'arrival' ? '↘' : variant === 'departure' ? '↗' : '●';
  const eyebrowColor = variant === 'arrival' ? C.ink : variant === 'departure' ? C.ocre : C.celeste;
  const breedSize = [r.breed, r.size].filter(Boolean).join(' · ');
  const isGuarderia = /guarder/i.test(`${r.spaceType || ''} ${r.service || ''} ${r.rateName || ''}`);
  const clickable = !!r.hubspotId;
  const openFicha = clickable ? () => navigate(`#/clients/${encodeURIComponent(r.hubspotId)}`) : undefined;
  return (
    <div
      className={`row fade-in ${tint}${clickable ? ' clickable' : ''}`}
      onClick={openFicha}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFicha(); } } : undefined}
      title={clickable ? 'Ver ficha del cliente' : undefined}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <span className="eyebrow tabular" style={{ color: eyebrowColor }}>
          {eyebrowIcon} {eyebrowLabel}
        </span>
        <span className="eyebrow eyebrow-sm" style={{ opacity: 0.55, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {r.spaceType || r.service}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
        <span className="display" style={{ fontSize: 22, lineHeight: 1 }}>{r.pet || r.guest || '—'}</span>
        {r.pet && r.guest && (
          <span style={{ fontSize: 13, opacity: 0.6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            · {r.guest}
          </span>
        )}
      </div>
      {breedSize && (
        <span className="eyebrow eyebrow-sm" style={{ opacity: 0.5, marginTop: 1 }}>{breedSize}{r.weight ? ` · ${r.weight} kg` : ''}</span>
      )}
      {(flags.length > 0 || isGuarderia) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
          {isGuarderia && <span className="pastilla brick">Prueba</span>}
          {flags.map((f) => (
            <span key={f.type} className={ALERT_STYLES[f.type].pastilla}>
              {ALERT_STYLES[f.type].label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function AlertRow({ res, flags }) {
  const tint = ALERT_STYLES[flags[0]?.type]?.tint || '';
  const clickable = !!res.hubspotId;
  const openFicha = clickable ? () => navigate(`#/clients/${encodeURIComponent(res.hubspotId)}`) : undefined;
  return (
    <div
      className={`row fade-in ${tint}${clickable ? ' clickable' : ''}`}
      onClick={openFicha}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFicha(); } } : undefined}
      title={clickable ? 'Ver ficha del cliente' : undefined}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <span className="display" style={{ fontSize: 22, lineHeight: 1 }}>{res.pet || res.guest}</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'flex-end' }}>
          {flags.map((f) => (
            <span key={f.type} className={ALERT_STYLES[f.type].pastilla}>{ALERT_STYLES[f.type].label}</span>
          ))}
        </div>
      </div>
      {res.pet && res.guest && (
        <span className="eyebrow eyebrow-sm" style={{ opacity: 0.55, marginTop: 2 }}>
          {res.guest} · {res.spaceType || res.service}
        </span>
      )}
      <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
        {flags.map((f) => (
          <p key={f.type} style={{ fontSize: 13, lineHeight: 1.4, margin: 0 }}>
            <span style={{ opacity: 0.5, fontWeight: 700 }}>{ALERT_STYLES[f.type].label}:</span> {f.detail}
          </p>
        ))}
      </div>
    </div>
  );
}

function Empty({ children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 16px', minHeight: 120 }}>
      <span className="eyebrow eyebrow-sm" style={{ opacity: 0.4 }}>{children}</span>
    </div>
  );
}

/* ============================================================
   ADMIN VIEW
   ============================================================ */

function AdminView({ config, meta, merged, pending, calendlyEvents, bridgeReservations, seoData, fetchErrors, refreshing, onSaveConfig, onSaveCapacity, onRefresh, onLoadDemo, onClearCache, onSwitchMode }) {
  const [draft, setDraft] = useState(config);
  const [capInput, setCapInput] = useState(meta.capacity);
  const [showScript, setShowScript] = useState(false);

  useEffect(() => setDraft(config), [config]);
  useEffect(() => setCapInput(meta.capacity), [meta.capacity]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(config);

  return (
    <div style={{ position: 'relative', minHeight: '100vh', paddingBottom: 100 }}>
      <PeakTL height={50} />
      <PeakTR height={50} />

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 32px 0' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 32, position: 'relative', zIndex: 5, gap: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <MountainMark size={36} />
            <div>
              <Wordmark size={36} />
              <div className="eyebrow eyebrow-sm" style={{ opacity: 0.6, marginTop: 4 }}>Operaciones · Admin</div>
            </div>
          </div>
          <button onClick={() => onSwitchMode('kiosk')} className="btn">
            Volver al kiosco
          </button>
        </header>

        {/* Sources config */}
        <div className="tile" style={{ padding: 28 }}>
          <div className="eyebrow eyebrow-sm" style={{ opacity: 0.6 }}>Orígenes de datos</div>
          <h3 className="display" style={{ fontSize: 32, lineHeight: 1, marginTop: 4, marginBottom: 8 }}>Google Sheets · Apps Script</h3>
          <p style={{ fontSize: 14, opacity: 0.75, lineHeight: 1.55, marginBottom: 24, maxWidth: 720 }}>
            Pega las URLs de los web apps de Apps Script y la clave secreta que configuraste en cada script.
            Si necesitas la plantilla del script, ábrela debajo.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16, marginBottom: 16 }}>
            <SourceField
              title="Mews · Reservas (Vista mensual)"
              eyebrow="Origen 1"
              status={merged.length > 0 ? `${merged.length} reservas` : (bridgeReservations.length > 0 ? `${bridgeReservations.length} reservas` : 'sin datos')}
              error={fetchErrors.bridge}
              urlValue={draft.bridgeUrl}
              keyValue={draft.bridgeKey}
              onUrlChange={(v) => setDraft({ ...draft, bridgeUrl: v })}
              onKeyChange={(v) => setDraft({ ...draft, bridgeKey: v })}
            />
            <SourceField
              title="HubSpot · Intake"
              eyebrow="Origen 2"
              status={pending.length > 0 ? `${pending.length} sin reserva` : 'enriquecimiento'}
              error={fetchErrors.hubspot}
              urlValue={draft.hubspotUrl}
              keyValue={draft.hubspotKey}
              onUrlChange={(v) => setDraft({ ...draft, hubspotUrl: v })}
              onKeyChange={(v) => setDraft({ ...draft, hubspotKey: v })}
              tone="celeste"
            />
            <SourceField
              title="Calendly · Citas"
              eyebrow="Origen 3"
              status={calendlyEvents.length > 0 ? `${calendlyEvents.length} eventos` : 'sin datos'}
              error={fetchErrors.calendly}
              urlValue={draft.calendlyUrl}
              keyValue={draft.calendlyKey}
              onUrlChange={(v) => setDraft({ ...draft, calendlyUrl: v })}
              onKeyChange={(v) => setDraft({ ...draft, calendlyKey: v })}
              tone="lila"
            />
            <SourceField
              title="SEO · Search Console"
              eyebrow="Origen 4"
              status={seoData?.summary ? `${seoData.queries?.length || 0} queries` : 'sin datos'}
              error={fetchErrors.seo}
              urlValue={draft.seoUrl}
              keyValue={draft.seoKey}
              onUrlChange={(v) => setDraft({ ...draft, seoUrl: v })}
              onKeyChange={(v) => setDraft({ ...draft, seoKey: v })}
              tone="celeste"
            />
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <button onClick={() => onSaveConfig(draft)} disabled={!dirty} className="btn">
              Guardar configuración
            </button>
            <button onClick={onRefresh} disabled={refreshing || (!draft.hubspotUrl && !draft.calendlyUrl && !draft.bridgeUrl && !draft.seoUrl)} className="btn celeste">
              {refreshing ? 'Actualizando…' : 'Probar / actualizar ahora'}
            </button>
            {dirty && <span className="eyebrow eyebrow-sm" style={{ color: C.brick }}>cambios sin guardar</span>}
            {meta.lastUpdated && !dirty && (
              <span className="eyebrow eyebrow-sm" style={{ opacity: 0.55 }}>
                última actualización: {new Date(meta.lastUpdated).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
        </div>

        {/* Capacity — compact single row */}
        <div className="tile" style={{ padding: '12px 16px', marginTop: 20, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span className="eyebrow eyebrow-sm" style={{ opacity: 0.7 }}>Capacidad total</span>
          <input
            type="number"
            value={capInput}
            onChange={(e) => setCapInput(Number(e.target.value) || 0)}
            className="input tabular"
            style={{ width: 70, fontSize: 14, textAlign: 'center', padding: '6px 8px' }}
            min={1}
          />
          <button onClick={() => onSaveCapacity(capInput)} className="btn celeste" style={{ padding: '6px 12px', fontSize: 13 }}>Guardar</button>
          <span className="eyebrow eyebrow-sm" style={{ opacity: 0.5 }}>Actual: {meta.capacity}</span>
        </div>

        {/* Apps Script template */}
        <div className="tile" style={{ padding: 24, marginTop: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div className="eyebrow eyebrow-sm" style={{ opacity: 0.6 }}>Recetas</div>
              <h3 className="display" style={{ fontSize: 28, lineHeight: 1, marginTop: 4 }}>Plantilla del Apps Script</h3>
            </div>
            <button onClick={() => setShowScript((s) => !s)} className="btn secondary sm">
              {showScript ? 'Ocultar' : 'Ver código'}
            </button>
          </div>
          <p style={{ fontSize: 14, opacity: 0.75, marginTop: 12, marginBottom: 16 }}>
            Pega esto en Extensiones → Apps Script de cada hoja. Cambia la SECRET, despliega como web app
            (Ejecutar como: yo / Acceso: cualquier persona) y copia la URL aquí arriba.
          </p>
          {showScript && (
            <pre className="code-block">{APPS_SCRIPT_TEMPLATE}</pre>
          )}
        </div>

        {/* Quick actions */}
        <div className="tile" style={{ padding: 24, marginTop: 20 }}>
          <div className="eyebrow eyebrow-sm" style={{ opacity: 0.6 }}>Atajos</div>
          <h3 className="display" style={{ fontSize: 28, lineHeight: 1, marginTop: 4, marginBottom: 16 }}>Acciones rápidas</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button onClick={onLoadDemo} className="btn">Cargar datos demo</button>
            <button onClick={() => { if (confirm('¿Borrar caché local?')) onClearCache(); }} className="btn danger">
              Borrar caché
            </button>
          </div>
        </div>

        {/* Status */}
        <div className="tile" style={{ padding: 24, marginTop: 20 }}>
          <div className="eyebrow eyebrow-sm" style={{ opacity: 0.6 }}>Estado</div>
          <h3 className="display" style={{ fontSize: 28, lineHeight: 1, marginTop: 4, marginBottom: 16 }}>Datos en sistema</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24 }}>
            <StatusItem label="Reservas (Mews)" value={String(merged.length)} />
            <StatusItem label="Por confirmar" value={String(pending.length)} />
            <StatusItem label="Con dossier HubSpot" value={String(merged.filter((r) => r._hasHubspot).length)} />
            <StatusItem label="Citas (Calendly)" value={String(calendlyEvents.length)} />
            <StatusItem label="Reservas (Bridge)" value={String(bridgeReservations.length)} />
            <StatusItem label="Capacidad" value={String(meta.capacity)} />
          </div>
        </div>

        <div style={{ marginTop: 32, padding: 20, background: 'rgba(33,57,44,0.04)', borderRadius: 16, fontSize: 13, lineHeight: 1.6, opacity: 0.85 }}>
          <p style={{ marginBottom: 8 }}>
            <strong style={{ letterSpacing: '0.05em' }}>Cómo funciona.</strong>{' '}
            La configuración y la caché se guardan en almacenamiento compartido. Cualquier dispositivo viendo la app
            verá los mismos orígenes y los mismos datos. La vista de kiosco se actualiza automáticamente cada 60 segundos.
          </p>
          <p style={{ marginBottom: 8 }}>
            <strong style={{ letterSpacing: '0.05em' }}>Match de fuentes.</strong>{' '}
            Mews es la fuente de verdad para las reservas. HubSpot enriquece con el dossier del perro
            (alergias, patologías, medicación, dieta) cruzando por <code style={{ background: C.amarillo, padding: '1px 4px', borderRadius: 3, fontSize: 12 }}>email</code>.
            Si una intake de HubSpot no tiene Mews aún, aparece como <strong>Por confirmar</strong>.
          </p>
          <p>
            <strong style={{ letterSpacing: '0.05em' }}>Acceso al admin.</strong>{' '}
            Añade <code style={{ background: C.amarillo, padding: '1px 4px', borderRadius: 3, fontSize: 12 }}>#admin</code> al final de la URL para volver aquí desde cualquier dispositivo.
          </p>
        </div>
      </div>
    </div>
  );
}

function SourceField({ title, eyebrow, status, error, urlValue, keyValue, onUrlChange, onKeyChange, tone = 'amarillo' }) {
  const bg = tone === 'celeste' ? 'rgba(120, 217, 216, 0.08)'
           : tone === 'lila'    ? 'rgba(173, 149, 230, 0.10)'
           : tone === 'ocre'    ? 'rgba(191, 178, 0, 0.10)'
           :                      'rgba(245, 245, 61, 0.08)';
  return (
    <div style={{ border: `1.5px solid ${C.ink}`, borderRadius: 16, padding: 20, background: bg }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
        <span className="eyebrow eyebrow-sm" style={{ opacity: 0.6 }}>{eyebrow}</span>
        <span className={`pastilla outline eyebrow-sm`} style={{ fontSize: 9 }}>{status}</span>
      </div>
      <h4 className="display" style={{ fontSize: 24, lineHeight: 1, marginBottom: 14 }}>{title}</h4>

      <label className="eyebrow eyebrow-sm" style={{ display: 'block', marginBottom: 6, opacity: 0.7 }}>URL del Apps Script</label>
      <input
        type="url"
        value={urlValue}
        onChange={(e) => onUrlChange(e.target.value)}
        placeholder="https://script.google.com/macros/s/.../exec"
        className="input mono"
        style={{ marginBottom: 12 }}
      />

      <label className="eyebrow eyebrow-sm" style={{ display: 'block', marginBottom: 6, opacity: 0.7 }}>Clave secreta</label>
      <input
        type="text"
        value={keyValue}
        onChange={(e) => onKeyChange(e.target.value)}
        placeholder="doggos-ops-..."
        className="input mono"
      />

      {error && (
        <div style={{ marginTop: 12, padding: '8px 12px', borderRadius: 10, background: 'rgba(162,58,42,0.12)', border: `1.5px solid ${C.brick}`, color: C.brick, fontSize: 12 }}>
          <strong style={{ letterSpacing: '0.06em' }}>Error:</strong> {error}
        </div>
      )}
    </div>
  );
}

function StatusItem({ label, value }) {
  return (
    <div>
      <div className="eyebrow eyebrow-sm" style={{ opacity: 0.6 }}>{label}</div>
      <div className="display tabular" style={{ fontSize: 28, lineHeight: 1, marginTop: 6 }}>{value}</div>
    </div>
  );
}

const APPS_SCRIPT_TEMPLATE = `// doggos · Sheets → JSON proxy
// Paste in Extensions → Apps Script of each sheet.
// 1) Change SECRET below.
// 2) Deploy → New deployment → Web app
//    · Execute as: Me
//    · Who has access: Anyone
// 3) Copy the /exec URL into the dashboard admin.

const SECRET = "doggos-ops-CHANGE-THIS";
const SHEET_NAME = "";  // empty = first sheet, or set tab name

function doGet(e) {
  if (e.parameter.key !== SECRET) {
    return out({ error: "unauthorized" });
  }
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets()[0];
    const data = sheet.getDataRange().getValues();
    if (data.length < 2) return out([]);

    // Disambiguate duplicate headers (e.g. two "Dirección" columns)
    const seen = {};
    const headers = data[0].map(h => {
      const name = String(h).trim();
      const count = (seen[name] || 0) + 1;
      seen[name] = count;
      return count === 1 ? name : name + " (" + count + ")";
    });

    const rows = data.slice(1)
      .filter(r => r.some(c => c !== "" && c !== null))
      .map(row => {
        const obj = {};
        headers.forEach((h, i) => {
          let v = row[i];
          if (v instanceof Date) v = v.toISOString();
          obj[h] = v;
        });
        return obj;
      });
    return out(rows);
  } catch (err) {
    return out({ error: err.toString() });
  }
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}`;
