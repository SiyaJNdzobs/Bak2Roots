const BASE = process.env.REACT_APP_BACKEND_URL;

export async function api(path, { method = 'GET', body, form } = {}) {
  const opts = { method, credentials: 'include', headers: {} };
  if (form) opts.body = form;
  else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const res = await fetch(`${BASE}/api${path}`, opts);
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    let msg = data?.detail;
    if (Array.isArray(msg)) msg = msg.map((d) => `${d.loc?.slice(-1)[0]}: ${d.msg}`).join('. ');
    const e = new Error(msg || 'Something went wrong. Please try again.');
    e.status = res.status;
    throw e;
  }
  return data;
}

export const fileUrl = (path) => `${BASE}/api${path}`;
export const src = (u) => (u && u.startsWith('/api') ? `${BASE}${u}` : u);
export const R = (c) => 'R' + (c / 100).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const CATS = ['TRANSPORT', 'ACCOMMODATION', 'ADVENTURE', 'CULTURAL', 'ENTERTAINMENT', 'DINING', 'NIGHTLIFE'];
export const catName = (c) => ({ TRANSPORT: 'Transport', ACCOMMODATION: 'Accommodation', ADVENTURE: 'Adventure and nature', CULTURAL: 'Cultural sightseeing', ENTERTAINMENT: 'Live entertainment and storytelling', DINING: 'Dining', NIGHTLIFE: 'Safe nightlife' }[c] || c);
export const unitName = (u) => ({ PER_DAY: 'per day', PER_PERSON_NIGHT: 'per person per night', PER_ROOM_NIGHT: 'per room per night', PER_GROUP_DAY: 'per group per day', PER_PERSON: 'per person' }[u]);
export const fmt = (s) => (s ? new Date(s).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }) : '');
