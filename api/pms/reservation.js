// One reservation.
//   GET  /api/pms/reservation?id=<uuid>   → full detail
//   POST /api/pms/reservation  { action, ... }
//     quote   { check_in, check_out, rate_plan_id, share, dog_count, service_ids, exclude_id? }
//     create  { owner_id, dog_ids, check_in, check_out, rate_plan_id, share, service_ids,
//               special_requests?, internal_notes?, confirm? }
//     update  { id, dog_ids, check_in, check_out, rate_plan_id, share, service_ids,
//               special_requests?, internal_notes?, discount_cents?, discount_reason? }
//     cancel  { id, reason? }
//     status  { id, status }            check-in / check-out / confirm / undo
//     kennel  { room_id, kennel_id|null }
// Prices and availability are always computed in the database (pms_quote,
// create_reservation, update_reservation); the browser never sends a price.
import { sendJson, readJson, getQuery, methodNotAllowed } from '../_lib/http.js';
import { requireSession } from '../_lib/session.js';
import { db } from '../_lib/db.js';
import {
  isUuid, isIsoDate, uuidList, text, BadRequest, sendDbError, sendFailure,
} from '../_lib/pms.js';

export const DETAIL_SELECT = `
  id, status, check_in, check_out, rooms_consumed, subtotal_cents, services_cents,
  discount_cents, discount_reason, total_cents, currency, cancellation_deadline,
  special_requests, internal_notes, source, booking_for, created_at, updated_at,
  cancelled_at, cancel_reason, rate_plan_id,
  owner:owners ( id, first_name, last_name, email, phone, address, authorized_pickup ),
  rate_plan:rate_plans ( id, name, weekday_price_cents, weekend_price_cents, free_cancellation_hours ),
  rooms:reservation_rooms ( id, room_index, kennel:kennels ( id, code, wing ) ),
  dogs:reservation_dogs ( id, nights, price_cents, reservation_room_id,
    dog:dogs ( id, name, breed, size, sex, approval_status, allergies, med_name, med_dose, food_brand, daily_grams ) ),
  services:reservation_services ( id, qty, price_cents, service:services ( id, name ) ),
  payments ( id, amount_cents, type, status, stripe_id, created_at )
`;

// Allowed status moves from the reservation screen. Cancelling has its own action;
// a cancelled booking is not revived here (it would need a fresh availability check).
const TRANSITIONS = {
  pending: ['confirmed', 'checked_in'],
  confirmed: ['pending', 'checked_in'],
  checked_in: ['confirmed', 'checked_out'],
  checked_out: ['checked_in'],
  cancelled: [],
};

function stay(body) {
  const { check_in, check_out, rate_plan_id } = body;
  if (!isIsoDate(check_in) || !isIsoDate(check_out) || check_out <= check_in) throw new BadRequest('invalid_range');
  if (!isUuid(rate_plan_id)) throw new BadRequest('invalid_rate_plan');
  const service_ids = uuidList(body.service_ids ?? []);
  if (!service_ids) throw new BadRequest('invalid_services');
  return { check_in, check_out, rate_plan_id, share: !!body.share, service_ids };
}

function dogIds(body) {
  const ids = uuidList(body.dog_ids);
  if (!ids || !ids.length) throw new BadRequest('no_dogs');
  return ids;
}

async function loadDetail(res, id) {
  const { data, error } = await db().from('reservations').select(DETAIL_SELECT).eq('id', id).maybeSingle();
  if (error) return sendDbError(res, 'reservation', error);
  if (!data) return sendJson(res, 404, { error: 'not_found' });
  data.rooms?.sort((a, b) => a.room_index - b.room_index);
  return sendJson(res, 200, { reservation: data });
}

async function dogsBelongTo(ownerId, ids) {
  const { data, error } = await db().from('dogs').select('id').eq('owner_id', ownerId).in('id', ids);
  if (error) throw error;
  return (data || []).length === new Set(ids).size;
}

export default async function handler(req, res) {
  try {
    if (!requireSession(req, res)) return;

    if (req.method === 'GET') {
      const { id } = getQuery(req);
      if (!isUuid(id)) return sendJson(res, 400, { error: 'invalid_id' });
      return await loadDetail(res, id);
    }
    if (req.method !== 'POST') return methodNotAllowed(res, ['GET', 'POST']);

    const body = await readJson(req);
    const s = db();

    switch (body.action) {
      case 'quote': {
        const st = stay(body);
        const count = Number(body.dog_count);
        if (!Number.isInteger(count) || count < 1 || count > 20) throw new BadRequest('no_dogs');
        const exclude = isUuid(body.exclude_id) ? body.exclude_id : null;
        const { data, error } = await s.rpc('pms_quote', {
          p_check_in: st.check_in, p_check_out: st.check_out, p_rate_plan: st.rate_plan_id,
          p_share: st.share, p_dog_count: count, p_service_ids: st.service_ids, p_exclude: exclude,
        });
        if (error) return sendDbError(res, 'quote', error);
        return sendJson(res, 200, { quote: data });
      }

      case 'create': {
        const st = stay(body);
        const dogs = dogIds(body);
        if (!isUuid(body.owner_id)) throw new BadRequest('invalid_owner');
        if (!(await dogsBelongTo(body.owner_id, dogs))) throw new BadRequest('dog_not_owned');
        const { data: id, error } = await s.rpc('create_reservation', {
          p_owner: body.owner_id, p_check_in: st.check_in, p_check_out: st.check_out,
          p_rate_plan: st.rate_plan_id, p_share: st.share, p_dog_ids: dogs,
          p_service_ids: st.service_ids, p_booking_for: 'self',
          p_special_requests: text(body.special_requests),
        });
        if (error) return sendDbError(res, 'create', error);
        const { error: e2 } = await s.from('reservations').update({
          source: 'staff',
          internal_notes: text(body.internal_notes),
          status: body.confirm ? 'confirmed' : 'pending',
          updated_at: new Date().toISOString(),
        }).eq('id', id);
        if (e2) return sendDbError(res, 'create', e2);
        return await loadDetail(res, id);
      }

      case 'update': {
        if (!isUuid(body.id)) throw new BadRequest('invalid_id');
        const st = stay(body);
        const dogs = dogIds(body);
        const { data: cur, error: e0 } = await s.from('reservations').select('owner_id').eq('id', body.id).maybeSingle();
        if (e0) return sendDbError(res, 'update', e0);
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (!(await dogsBelongTo(cur.owner_id, dogs))) throw new BadRequest('dog_not_owned');
        const discount = Math.round(Number(body.discount_cents || 0));
        if (!Number.isFinite(discount) || discount < 0) throw new BadRequest('invalid_discount');
        const { error } = await s.rpc('update_reservation', {
          p_res: body.id, p_check_in: st.check_in, p_check_out: st.check_out,
          p_rate_plan: st.rate_plan_id, p_share: st.share, p_dog_ids: dogs,
          p_service_ids: st.service_ids,
          p_special_requests: text(body.special_requests),
          p_internal_notes: text(body.internal_notes),
          p_discount_cents: discount,
          p_discount_reason: text(body.discount_reason, 200),
        });
        if (error) return sendDbError(res, 'update', error);
        return await loadDetail(res, body.id);
      }

      case 'cancel': {
        if (!isUuid(body.id)) throw new BadRequest('invalid_id');
        const { data, error } = await s.from('reservations')
          .update({
            status: 'cancelled', cancelled_at: new Date().toISOString(),
            cancel_reason: text(body.reason, 500), updated_at: new Date().toISOString(),
          })
          .eq('id', body.id).in('status', ['pending', 'confirmed'])
          .select('id');
        if (error) return sendDbError(res, 'cancel', error);
        if (!data?.length) return sendJson(res, 409, { error: 'not_cancellable' });
        return await loadDetail(res, body.id);
      }

      case 'status': {
        if (!isUuid(body.id)) throw new BadRequest('invalid_id');
        const to = body.status;
        const from = Object.keys(TRANSITIONS).filter((k) => TRANSITIONS[k].includes(to));
        if (!from.length) throw new BadRequest('invalid_status');
        const { data, error } = await s.from('reservations')
          .update({ status: to, updated_at: new Date().toISOString() })
          .eq('id', body.id).in('status', from)
          .select('id');
        if (error) return sendDbError(res, 'status', error);
        if (!data?.length) return sendJson(res, 409, { error: 'invalid_transition' });
        return await loadDetail(res, body.id);
      }

      case 'kennel': {
        if (!isUuid(body.room_id)) throw new BadRequest('invalid_room');
        if (body.kennel_id !== null && !isUuid(body.kennel_id)) throw new BadRequest('invalid_kennel');
        const { error } = await s.rpc('assign_kennel', { p_room: body.room_id, p_kennel: body.kennel_id });
        if (error) return sendDbError(res, 'kennel', error);
        return sendJson(res, 200, { ok: true });
      }

      default:
        throw new BadRequest('unknown_action');
    }
  } catch (err) {
    if (err?.message && err?.code && !(err instanceof BadRequest)) return sendDbError(res, 'reservation', err);
    return sendFailure(res, 'reservation', err);
  }
}
