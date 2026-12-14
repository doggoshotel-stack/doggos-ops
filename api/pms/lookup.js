// Reference data and customer lookup for the reservation screens.
//   GET  /api/pms/lookup?kind=meta            → config, rate plans, extras, kennels
//   GET  /api/pms/lookup?kind=owners&q=...    → owners matching name / email / phone, with dogs
//   POST /api/pms/lookup { kind:'owner', first_name, last_name, email, phone, dogs:[{name, breed}] }
//   POST /api/pms/lookup { kind:'dog', owner_id, name, breed }
import { sendJson, readJson, getQuery, methodNotAllowed } from '../_lib/http.js';
import { requireSession } from '../_lib/session.js';
import { db } from '../_lib/db.js';
import { isUuid, text, BadRequest, sendDbError, sendFailure } from '../_lib/pms.js';

const OWNER_SELECT = 'id, first_name, last_name, email, phone, dogs ( id, name, breed, approval_status )';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function meta(res) {
  const s = db();
  const [config, plans, services, kennels] = await Promise.all([
    s.from('config').select('total_rooms, max_dogs_per_room, currency, iva_rate').eq('id', 1).maybeSingle(),
    s.from('rate_plans').select('id, name, weekday_price_cents, weekend_price_cents, free_cancellation_hours').eq('active', true).order('created_at'),
    s.from('services').select('id, name, price_cents, billing, no_sundays').eq('active', true).order('sort_order'),
    s.from('kennels').select('id, code, wing, sort_order').eq('active', true).order('sort_order'),
  ]);
  const failed = [config, plans, services, kennels].find((r) => r.error);
  if (failed) return sendDbError(res, 'lookup', failed.error);
  return sendJson(res, 200, {
    config: config.data, rate_plans: plans.data, services: services.data, kennels: kennels.data,
  });
}

async function owners(res, q) {
  // Strip characters that have meaning in PostgREST filter syntax.
  const needle = String(q || '').replace(/[,()*%\\:"']/g, ' ').trim().slice(0, 80);
  let query = db().from('owners').select(OWNER_SELECT).order('last_name').limit(20);
  if (needle) {
    const words = needle.split(/\s+/).filter(Boolean).slice(0, 3);
    for (const w of words) {
      query = query.or(`first_name.ilike.*${w}*,last_name.ilike.*${w}*,email.ilike.*${w}*,phone.ilike.*${w}*`);
    }
  }
  const { data, error } = await query;
  if (error) return sendDbError(res, 'lookup', error);
  return sendJson(res, 200, { owners: data });
}

function dogRow(owner_id, d) {
  const name = text(d?.name, 80);
  if (!name) throw new BadRequest('dog_name_required');
  return { owner_id, name, breed: text(d?.breed, 80) };
}

export default async function handler(req, res) {
  try {
    if (!requireSession(req, res)) return;

    if (req.method === 'GET') {
      const { kind, q } = getQuery(req);
      if (kind === 'meta') return await meta(res);
      if (kind === 'owners') return await owners(res, q);
      throw new BadRequest('unknown_kind');
    }
    if (req.method !== 'POST') return methodNotAllowed(res, ['GET', 'POST']);

    const body = await readJson(req);
    const s = db();

    if (body.kind === 'owner') {
      const email = text(body.email, 200)?.toLowerCase();
      if (!email || !EMAIL.test(email)) throw new BadRequest('invalid_email');
      const first_name = text(body.first_name, 80);
      if (!first_name) throw new BadRequest('name_required');
      const dogs = Array.isArray(body.dogs) ? body.dogs.filter((d) => text(d?.name)) : [];
      dogs.forEach((d) => dogRow('x', d)); // validate before writing anything

      const { data: owner, error } = await s.from('owners')
        .insert({ email, first_name, last_name: text(body.last_name, 80), phone: text(body.phone, 40) })
        .select('id').single();
      if (error) {
        if (error.code === '23505') return sendJson(res, 409, { error: 'email_exists' });
        return sendDbError(res, 'lookup', error);
      }
      if (dogs.length) {
        const { error: e2 } = await s.from('dogs').insert(dogs.map((d) => dogRow(owner.id, d)));
        if (e2) return sendDbError(res, 'lookup', e2);
      }
      const { data, error: e3 } = await s.from('owners').select(OWNER_SELECT).eq('id', owner.id).single();
      if (e3) return sendDbError(res, 'lookup', e3);
      return sendJson(res, 201, { owner: data });
    }

    if (body.kind === 'dog') {
      if (!isUuid(body.owner_id)) throw new BadRequest('invalid_owner');
      const { data, error } = await s.from('dogs').insert(dogRow(body.owner_id, body))
        .select('id, name, breed, approval_status').single();
      if (error) return sendDbError(res, 'lookup', error);
      return sendJson(res, 201, { dog: data });
    }

    throw new BadRequest('unknown_kind');
  } catch (err) {
    return sendFailure(res, 'lookup', err);
  }
}
