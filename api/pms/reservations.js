// GET /api/pms/reservations?from=YYYY-MM-DD&to=YYYY-MM-DD
// Reservations whose stay overlaps [from, to). Defaults: 30 days back → 90 days ahead.
import { sendJson, getQuery, methodNotAllowed } from '../_lib/http.js';
import { requireSession } from '../_lib/session.js';
import { db } from '../_lib/db.js';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function isoDay(d) {
  return d.toISOString().slice(0, 10);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    if (!requireSession(req, res)) return;
    const q = getQuery(req);
    const today = new Date();
    const from = ISO.test(q.from || '') ? q.from : isoDay(new Date(today.getTime() - 30 * 864e5));
    const to = ISO.test(q.to || '') ? q.to : isoDay(new Date(today.getTime() + 90 * 864e5));

    const { data, error } = await db()
      .from('reservations')
      .select(`
        id, status, check_in, check_out, rooms_consumed,
        subtotal_cents, services_cents, discount_cents, total_cents, currency,
        special_requests, internal_notes, source, created_at,
        owner:owners ( id, first_name, last_name, email, phone ),
        rate_plan:rate_plans ( name ),
        rooms:reservation_rooms ( id, room_index, kennel_id ),
        dogs:reservation_dogs ( nights, price_cents, reservation_room_id, dog:dogs ( id, name, breed ) ),
        services:reservation_services ( qty, price_cents, service:services ( name ) ),
        payments ( amount_cents, type, status, created_at )
      `)
      .lt('check_in', to)
      .gt('check_out', from)
      .order('check_in', { ascending: true })
      .limit(1000);

    if (error) {
      console.error('[pms/reservations]', error);
      return sendJson(res, 502, { error: 'db_error' });
    }

    // Kennels taken out of service (maintenance, holds) in the same window.
    const { data: blocks, error: bErr } = await db()
      .from('blocks')
      .select('id, start_date, end_date, rooms, reason')
      .lt('start_date', to)
      .gt('end_date', from);
    if (bErr) {
      console.error('[pms/reservations] blocks', bErr);
      return sendJson(res, 502, { error: 'db_error' });
    }
    return sendJson(res, 200, { from, to, reservations: data, blocks });
  } catch (err) {
    console.error('[pms/reservations]', err);
    return sendJson(res, 500, { error: 'server_misconfigured' });
  }
}
