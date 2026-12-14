// Browser-side calls to the PMS server functions (api/pms/*).
// Auth is an httpOnly cookie, so no secrets ever live in this bundle.

async function call(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api/pms/${path}`, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON error page */ }
  if (!res.ok) {
    const err = new Error(data?.error || `http_${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const pmsApi = {
  me: () => call('me'),
  login: (password) => call('login', { method: 'POST', body: { password } }),
  logout: () => call('logout', { method: 'POST' }),
  reservations: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return call(`reservations${qs ? `?${qs}` : ''}`);
  },
  reservation: (id) => call(`reservation?id=${encodeURIComponent(id)}`),
  act: (action, body) => call('reservation', { method: 'POST', body: { action, ...body } }),
  meta: () => call('lookup?kind=meta'),
  owners: (q) => call(`lookup?kind=owners&q=${encodeURIComponent(q || '')}`),
  createOwner: (owner) => call('lookup', { method: 'POST', body: { kind: 'owner', ...owner } }),
  createDog: (dog) => call('lookup', { method: 'POST', body: { kind: 'dog', ...dog } }),
};
