import React, { useState } from 'react';
import { NavLink, Routes, Route } from 'react-router-dom';
import { api, R, fmt, fileUrl } from '../api';
import { useAuth } from '../App.jsx';
import { useData } from './Public.jsx';
import { Field } from './Auth.jsx';

const LINKS = [['', 'Overview'], ['verification', 'Verification'], ['users', 'Users'], ['bookings', 'Bookings'], ['gigs', 'Gigs'], ['sos', 'SOS & Distress'], ['finance', 'Finance and ledger'],
  ['communities', 'Communities'], ['catalog', 'Price requests'], ['reviews', 'Reviews'], ['operator-feedback', 'Operator feedback'], ['feedback', 'Feedback'], ['popia', 'POPIA requests'], ['outbox', 'Email and WhatsApp log'], ['audit', 'Audit log'], ['media', 'Tour video'], ['admins', 'Admins']];

function useAct(reload) {
  const [msg, setMsg] = useState('');
  const [isErr, setIsErr] = useState(false);
  const act = async (fn, ok) => {
    setMsg(''); setIsErr(false);
    try { const r = await fn(); setMsg(typeof ok === 'function' ? ok(r) : (ok || JSON.stringify(r))); reload && reload(); }
    catch (x) { setIsErr(true); setMsg(x.message); }
  };
  return [msg, act, isErr];
}

function Overview() {
  const [o, load] = useData('/admin/overview'); const [msg, act] = useAct(load);
  if (!o) return <p>Loading</p>;
  const s = [['Paid bookings', o.bookings_paid], ['Gross collected', R(o.gross_cents)], ['Bak2Roots commission', R(o.commission_cents)], ['Paid out', R(o.paid_out_cents)], ['Local income generated', R(o.local_income_cents)],
    ['Open gigs', o.open_gigs], ['Documents to verify', o.pending_docs], ['Accounts pending', o.pending_users], ['Unanswered SOS', o.open_sos], ['Failed transfers', o.failed_transfers], ['Open POPIA requests', o.open_popia], ['Price requests', o.price_requests]];
  return <><h2>Overview</h2><div className="grid3">{s.map(([l, v]) => <div className="stat" key={l} data-testid={`stat-${l.toLowerCase().replace(/ /g, '-')}`}><span className="muted">{l}</span><b>{v}</b></div>)}</div>
    <p className="muted" style={{ marginTop: 16 }}>People: {Object.entries(o.people).map(([k, v]) => `${k.toLowerCase()} ${v}`).join(', ')}</p>
    <div className="card tint" style={{ marginTop: 20 }}><b>Automated operations</b><p className="muted">Payouts, trip completion, reminders, document expiry checks, safety escalations and location clean-up run every 15 minutes.</p>
      <button className="btn" onClick={() => act(() => api('/admin/jobs/run', { method: 'POST' }))} data-testid="run-jobs-btn">Run jobs now</button>{msg && <div className="okmsg mono" data-testid="jobs-result">{msg}</div>}</div></>;
}

function Verification() {
  const [v, load] = useData('/admin/verification'); const [msg, act] = useAct(load);
  const decide = (id, approve) => { const reason = approve ? '' : window.prompt('Reason for rejecting'); if (!approve && !reason) return; act(() => api(`/admin/documents/${id}/decide`, { method: 'POST', body: { approve, reason } }), 'Saved.'); };
  if (!v) return <p>Loading</p>;
  return <><h2>Verification queue</h2>{msg && <div className="okmsg">{msg}</div>}
    <h3>Documents</h3><div className="table-wrap"><table><tbody>{v.documents.map((d) => <tr key={d.id} data-testid="verify-doc-row"><td>{d.owner} <span className="muted">{d.owner_role}</span></td><td>{d.doc_type.replace(/_/g, ' ').toLowerCase()}</td><td>{d.expires_at?.slice(0, 10)}</td>
      <td>{d.has_file ? <a href={fileUrl(`/documents/${d.id}/file`)} target="_blank" rel="noreferrer">View</a> : <span className="muted">No file</span>}</td><td><button className="btn small" onClick={() => decide(d.id, true)} data-testid="approve-doc-btn">Approve</button> <button className="btn small ghost" onClick={() => decide(d.id, false)}>Reject</button></td></tr>)}</tbody></table></div>
    {!v.documents.length && <p className="muted">No documents waiting.</p>}
    <h3 style={{ marginTop: 24 }}>Accounts waiting</h3>{v.users.map((u) => <div className="row" key={u.id}><span>{u.first_name} {u.last_name}, {u.role.toLowerCase()}, {u.email}</span>
      <button className="btn small" onClick={() => act(() => api(`/admin/users/${u.id}/status`, { method: 'POST', body: { status: 'ACTIVE', reason: 'All documents verified' } }), 'Account activated.')} data-testid="activate-user-btn">Activate</button></div>)}
    <h3 style={{ marginTop: 24 }}>Drivers and vehicles</h3>{[...v.drivers.map((d) => ['driver', d.id, d.name]), ...v.vehicles.map((x) => ['vehicle', x.id, `${x.label} ${x.registration}`])].map(([k, id, n]) =>
      <div className="row" key={id}><span>{k}: {n}</span><button className="btn small" onClick={() => act(() => api(`/admin/fleet/${k}/${id}/decide`, { method: 'POST', body: { approve: true } }), 'Verified.')}>Approve</button></div>)}</>;
}

function Users() {
  const [role, setRole] = useState(''); const [us, load] = useData(`/admin/users?role_name=${role}`, [role]); const [msg, act, isErr] = useAct(load); const { user } = useAuth();
  const status = (id, s) => { const reason = window.prompt(`Reason to set ${s.toLowerCase()}`); reason && act(() => api(`/admin/users/${id}/status`, { method: 'POST', body: { status: s, reason } }), 'Updated.'); };
  const warn = (id) => { const text = window.prompt('Private warning text'); text && act(() => api(`/admin/users/${id}/warning`, { method: 'POST', body: { text } }), 'Warning issued.'); };
  const reset = (id) => { const p = window.prompt('Temporary password, 10 or more characters with letters and numbers'); p && act(() => api(`/admin/users/${id}/reset-password`, { method: 'POST', body: { temp_password: p } }), 'Password reset. They must change it at next login.'); };
  const resetRole = () => {
    const p = window.prompt(`New temporary password for ALL ${role.toLowerCase()} accounts (10+ characters, letters and numbers, e.g. ${role === 'GUIDE' ? 'Guide2026pass' : 'Operator2026pass'})`);
    if (!p) return;
    act(() => api('/admin/users/reset-role-password', { method: 'POST', body: { role, temp_password: p } }), (r) => `Updated and unlocked ${r.updated} ${role.toLowerCase()} account(s).`);
  };
  return <><h2>Users</h2><div className="tabs">{['', 'TOURIST', 'GUIDE', 'SECURITY', 'OPERATOR', 'ADMIN'].map((r) => <button key={r} className={role === r ? 'on' : ''} onClick={() => setRole(r)}>{r ? r.toLowerCase() : 'all'}</button>)}</div>
    {user.admin_level === 'MASTER' && ['GUIDE', 'SECURITY', 'OPERATOR', 'TOURIST'].includes(role) && <p style={{ marginTop: 8 }}><button className="btn small" onClick={resetRole} data-testid={`reset-role-${role.toLowerCase()}`}>Reset password &amp; unlock all {role.toLowerCase()}s</button></p>}
    {msg && <div className={isErr ? 'err' : 'okmsg'}>{msg}</div>}<div className="table-wrap"><table><tbody>{us?.map((u) => <tr key={u.id} data-testid="user-row"><td>{u.first_name} {u.last_name}<br /><span className="muted mono">{u.email}</span></td><td>{u.role.toLowerCase()} {u.admin_function}</td><td><span className="tag">{u.status}</span> {u.warnings ? `${u.warnings} warnings` : ''}</td>
      <td>{u.role !== 'ADMIN' && <><button className="btn small ghost" onClick={() => status(u.id, 'PAUSED')}>Pause</button> <button className="btn small ghost" onClick={() => status(u.id, 'SUSPENDED')}>Suspend</button> <button className="btn small ghost" onClick={() => status(u.id, 'ACTIVE')}>Reactivate</button> <button className="btn small ghost" onClick={() => warn(u.id)}>Warn</button> </>}
        {(u.role !== 'ADMIN' || user.admin_level === 'MASTER') && u.id !== user.id && <button className="btn small ghost" onClick={() => reset(u.id)}>Reset password</button>}</td></tr>)}</tbody></table></div></>;
}

// key by `what` so switching admin lists remounts and never renders stale rows with the new columns
function ListView(props) { return <ListViewInner key={props.what} {...props} />; }

function ListViewInner({ what, title, cols, actions }) {
  const [rows, load] = useData(`/admin/list/${what}`, [what]); const [msg, act] = useAct(load);
  return <><h2>{title}</h2><p><a className="btn small ghost" href={fileUrl(`/admin/export/${what}.csv`)} data-testid={`export-${what}`}>Export CSV</a></p>{msg && <div className="okmsg">{msg}</div>}
    <div className="table-wrap"><table><thead><tr>{cols.map(([k, l]) => <th key={k}>{l}</th>)}{actions && <th />}</tr></thead><tbody>{rows?.map((r) => <tr key={r.id || r.ref}>{cols.map(([k, , f]) => <td key={k}>{f ? f(r[k], r) : String(r[k] ?? '')}</td>)}{actions && <td>{actions(r, act)}</td>}</tr>)}</tbody></table></div>
    {rows && !rows.length && <p className="muted">Nothing here yet.</p>}</>;
}

function Media() {
  const [m, load] = useData('/media/tour'); const [msg, act] = useAct(load);
  const up = (e) => { e.preventDefault(); const fd = new FormData(); fd.append('file', e.target.file.files[0]); fd.append('caption', e.target.caption.value); act(() => api('/admin/media/tour', { method: 'POST', form: fd }), 'Video replaced on the home and tour pages.'); };
  return <><h2>Community tour video</h2><p>Current: {m?.kind === 'video' ? `uploaded video, ${m.updated_at && fmt(m.updated_at)}` : 'default aerial view'}. Replace anytime to update the home and virtual tour showcase.</p>
    <form onSubmit={up} className="card" style={{ maxWidth: 520 }}><label>Video file (MP4 or WebM, 16:9, under 200 MB)<input name="file" type="file" accept="video/mp4,video/webm" required data-testid="video-file-input" /></label>
      <label>Caption<input name="caption" defaultValue={m?.caption} data-testid="video-caption-input" /></label><p><button className="btn" data-testid="replace-video-btn">Replace video</button></p></form>{msg && <div className="okmsg">{msg}</div>}<Generate /></>;
}

function Generate() {
  const [pk] = useData('/packages'); const [task, setTask] = useState(null); const [err, setErr] = useState('');
  const [v, setV] = useState('Realistic slow aerial drone shot gliding over the coastline and river mouth of Port Shepstone on the South Coast of South Africa at golden hour, turquoise ocean waves, lush coastal hills, natural colours, documentary style');
  const [img, setImg] = useState({ slug: '', prompt: 'Natural documentary photograph of a coastal guesthouse overlooking the Indian Ocean in Port Shepstone, South Africa, warm daylight, lush greenery, welcoming stoep' });
  const run = async (body) => { setErr(''); try { const { id } = await api('/admin/generate', { method: 'POST', body }); setTask({ id, status: 'RUNNING' });
    const t = setInterval(async () => { const s = await api(`/admin/generate/${id}`); setTask(s); if (s.status !== 'RUNNING') clearInterval(t); }, 5000); } catch (x) { setErr(x.message); } };
  return <div className="card" style={{ marginTop: 28 }}><h3>Generate media with AI</h3>
    <p className="muted">Create a 10-second aerial video for the community showcase or a fresh cover photo for a featured package.</p>
    <Field label="Video description" type="textarea" value={v} onChange={(e) => setV(e.target.value)} testid="gen-video-prompt" />
    <p><button className="btn small" disabled={task?.status === 'RUNNING'} onClick={() => run({ kind: 'video', prompt: v })} data-testid="gen-video-btn">Generate aerial video</button></p>
    <label>Package<select value={img.slug} onChange={(e) => setImg({ ...img, slug: e.target.value })} data-testid="gen-image-package"><option value="">Choose</option>{pk?.map((p) => <option key={p.slug} value={p.slug}>{p.title}</option>)}</select></label>
    <Field label="Photo description" type="textarea" value={img.prompt} onChange={(e) => setImg({ ...img, prompt: e.target.value })} testid="gen-image-prompt" />
    <p><button className="btn small" disabled={task?.status === 'RUNNING' || !img.slug} onClick={() => run({ kind: 'image', prompt: img.prompt, package_slug: img.slug })} data-testid="gen-image-btn">Generate package photo</button></p>
    {task && <div className={task.status === 'FAILED' ? 'err' : 'okmsg'} data-testid="gen-status">{task.status === 'RUNNING' ? 'Generating, keep this page open' : task.status === 'DONE' ? 'Done. It is now live on the site.' : task.error}</div>}
    {err && <div className="err">{err}</div>}</div>;
}

function Communities() {
  const [cs, load] = useData('/admin/communities'); const [msg, act] = useAct(load);
  const [f, setF] = useState({ name: '', province: 'KwaZulu-Natal', radius_km: 45, whatsapp_group_url: '', forward_phone: '0672598417', about: '' });
  const add = (e) => { e.preventDefault(); act(() => api('/admin/communities', { method: 'POST', body: { ...f, radius_km: +f.radius_km } }), 'Community added. It now appears on operator sign-up.'); setF({ name: '', province: 'KwaZulu-Natal', radius_km: 45, whatsapp_group_url: '', forward_phone: '0672598417', about: '' }); };
  const setGroup = (c) => {
    const link = window.prompt(`Paste the Tier 2 WhatsApp group invite link for ${c.name} (https://chat.whatsapp.com/...)`, c.whatsapp_group_url || '');
    if (link === null) return;
    act(() => api(`/admin/communities/${c.id}`, { method: 'PATCH', body: { whatsapp_group_url: link.trim() } }), 'WhatsApp group link saved. QR code updated on Operator sign-up.');
  };
  const setForward = (c) => {
    const ph = window.prompt(`WhatsApp number that receives route notices to forward for ${c.name}`, c.forward_phone || '0672598417');
    if (ph === null) return;
    act(() => api(`/admin/communities/${c.id}`, { method: 'PATCH', body: { forward_phone: ph.trim() } }), 'Forwarding WhatsApp number updated.');
  };
  return <><h2>Communities</h2><p className="muted">Only admins can add communities. Operators pick from this list during sign-up, their address is verified inside the radius, and the Tier 2 WhatsApp group QR code appears under Operator sign-up.</p>
    {msg && <div className="okmsg">{msg}</div>}
    <div className="list">{cs?.map((c) => <div className="row" key={c.id}>
      <div><b>{c.name}</b> <span className="muted">({c.province})</span><br /><span className="muted mono" style={{ fontSize: '.82rem' }}>Radius {c.radius_km} km{c.center_lat != null ? ` • ${Number(c.center_lat).toFixed(4)}, ${Number(c.center_lng).toFixed(4)}` : ''}</span>
        <div className="muted" style={{ fontSize: '.82rem', marginTop: 3 }}>Tier 2 WhatsApp group: {c.whatsapp_group_url ? <a href={c.whatsapp_group_url} target="_blank" rel="noreferrer">{c.whatsapp_group_url}</a> : 'Not set yet'}</div>
        <div className="muted" style={{ fontSize: '.82rem', marginTop: 2 }}>Route forwarding number: <span className="mono">{c.forward_phone || '0672598417'}</span></div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn small ghost" onClick={() => setGroup(c)} data-testid={`comm-wa-btn-${c.name.toLowerCase().replace(/\s+/g, '-')}`}>Set WhatsApp group link</button>
        <button className="btn small ghost" onClick={() => setForward(c)}>Set forwarding number</button>
        <button className={`btn small ${c.active ? 'ghost' : ''}`} onClick={() => act(() => api(`/admin/communities/${c.id}`, { method: 'PATCH', body: { active: !c.active } }), c.active ? 'Community paused.' : 'Community activated.')}>{c.active ? 'Active — Pause' : 'Paused — Activate'}</button>
      </div>
    </div>)}</div>
    <form className="card" style={{ maxWidth: 480, marginTop: 24 }} onSubmit={add}><h3>Add a new community</h3>
      <Field label="Community name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Margate" testid="comm-name" />
      <Field label="Province" required value={f.province} onChange={(e) => setF({ ...f, province: e.target.value })} testid="comm-province" />
      <Field label="Verification radius (km)" type="number" min={2} max={250} value={f.radius_km} onChange={(e) => setF({ ...f, radius_km: e.target.value })} testid="comm-radius" />
      <Field label="Tier 2 WhatsApp group invite link (optional)" value={f.whatsapp_group_url} onChange={(e) => setF({ ...f, whatsapp_group_url: e.target.value })} placeholder="https://chat.whatsapp.com/..." testid="comm-wa-url" />
      <Field label="Route forwarding WhatsApp number" value={f.forward_phone} onChange={(e) => setF({ ...f, forward_phone: e.target.value })} placeholder="0672598417" testid="comm-forward-phone" />
      <Field label="Short description" type="textarea" value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} testid="comm-about" />
      <p style={{ marginBottom: 0 }}><button className="btn small" data-testid="comm-add-btn">Add community</button></p>
    </form></>;
}

function Admins() {
  const { user } = useAuth(); const [f, setF] = useState({ first_name: '', last_name: '', email: '', function: '', temp_password: '' }); const [msg, act] = useAct();
  if (user.admin_level !== 'MASTER') return <><h2>Admins</h2><p className="muted">Only the Master Admin adds admins and resets admin passwords.</p></>;
  return <><h2>Add an admin</h2><div style={{ maxWidth: 480 }}>{Object.keys(f).map((k) => <Field key={k} label={k.replace('_', ' ')} type={k === 'temp_password' ? 'password' : 'text'} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} testid={`admin-add-${k}`} />)}
    <p><button className="btn" onClick={() => act(() => api('/admin/admins', { method: 'POST', body: f }), 'Admin added. They must change the password at first login.')} data-testid="admin-add-btn">Add admin</button></p>{msg && <div className="okmsg">{msg}</div>}</div></>;
}

function FinanceReport() {
  const [rep, load] = useData('/admin/finance/report');
  if (!rep) return <p>Loading</p>;
  const s = rep.summary || {};
  const cards = [
    ['Operator gross sales', R(s.operator_gross_cents || 0)],
    ['Platform fee (9%)', R(s.operator_fees_cents || 0)],
    ['Net operator payouts', R(s.operator_net_cents || 0)],
    ['Paid out', R(s.operator_paid_cents || 0)],
    ['Scheduled / pending', R(s.operator_scheduled_cents || 0)],
    ['Bak2Roots commission', R(s.commission_cents || 0)],
  ];
  return <>
    <h2>Finance, operator payouts &amp; reports</h2>
    <p className="muted" style={{ marginTop: 0 }}>Bookings can be cancelled within 48 hours of payment; operator payouts release automatically once that window closes. Exact gross sales, 9% platform fee, and net payout are tracked per operator.</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
      <a className="btn small" href={fileUrl('/admin/finance/report.pdf')} data-testid="download-finance-pdf">Download Payout Report (PDF)</a>
      <a className="btn small ghost" href={fileUrl('/admin/finance/report.csv')} data-testid="download-finance-csv">Download Payout Report (CSV)</a>
      <a className="btn small ghost" href={fileUrl('/admin/export/ledger.csv')} data-testid="export-ledger">Export Raw Ledger (CSV)</a>
      <button type="button" className="btn small ghost" onClick={load} data-testid="refresh-finance-btn">Refresh &amp; release due payouts</button>
    </div>
    <div className="grid3" style={{ marginBottom: 22 }}>
      {cards.map(([l, v]) => <div className="stat" key={l}><span className="muted">{l}</span><b>{v}</b></div>)}
    </div>

    <h3>Exact payout breakdown by operator &amp; 6-month baseline</h3>
    <div className="table-wrap" style={{ marginBottom: 28 }}>
      <table data-testid="operator-payout-table">
        <thead>
          <tr>
            <th>Operator</th>
            <th>Category</th>
            <th>Bookings</th>
            <th>Gross Sales</th>
            <th>Fee (9%)</th>
            <th>Net Payout</th>
            <th>Paid Out</th>
            <th>Scheduled</th>
            <th>6M Base Revenue</th>
            <th>6M Base Bookings</th>
            <th>6M Foot Traffic</th>
          </tr>
        </thead>
        <tbody>
          {rep.by_operator?.map((o) => (
            <tr key={o.operator_id}>
              <td><b>{o.operator_name}</b></td>
              <td>{o.category}</td>
              <td>{o.bookings_count}</td>
              <td className="mono">{R(o.gross_cents)}</td>
              <td className="mono">{R(o.fee_cents)}</td>
              <td className="mono"><b>{R(o.net_cents)}</b></td>
              <td className="mono">{R(o.paid_cents)}</td>
              <td className="mono">{R(o.scheduled_cents)}</td>
              <td className="mono">{R(o.baseline_6m_revenue_cents)}</td>
              <td>{o.baseline_6m_bookings ?? '—'}</td>
              <td>{o.baseline_6m_traffic ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    <h3>Transaction-level payout ledger</h3>
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Booking</th><th>Party</th><th>Gross</th><th>Fee (9%)</th><th>Net Amount</th><th>Status</th><th>Release</th><th>Paid</th></tr>
        </thead>
        <tbody>
          {rep.ledger?.map((e) => (
            <tr key={e.id}>
              <td className="mono">{e.booking_ref}</td>
              <td>{e.label}{e.listing_name && e.listing_name !== e.label ? <div className="muted" style={{ fontSize: '.78rem' }}>{e.listing_name}</div> : null}</td>
              <td className="mono">{e.gross_cents != null ? R(e.gross_cents) : '—'}</td>
              <td className="mono">{e.fee_cents != null ? R(e.fee_cents) : '—'}</td>
              <td className="mono"><b>{R(e.amount_cents)}</b></td>
              <td><span className={`tag ${e.status === 'PAID' ? 'ok' : e.status === 'FAILED' ? 'bad' : ''}`}>{e.status}</span></td>
              <td>{t(e.release_at)}</td>
              <td>{t(e.paid_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </>;
}

const t = (v) => fmt(v); const money = (v) => (v != null ? R(v) : '');
const decideBtn = (url) => (r, act) => r.status === 'PENDING' || r.status === 'OPEN' ? <><button className="btn small" onClick={() => act(() => api(url(r), { method: 'POST', body: { approve: true, reason: 'Approved' } }), 'Done.')}>Approve</button> <button className="btn small ghost" onClick={() => act(() => api(url(r), { method: 'POST', body: { approve: false, reason: 'Declined' } }), 'Declined.')}>Decline</button></> : null;

export function Admin() {
  return <div className="wrap side fade"><nav>{LINKS.map(([to, l]) => <NavLink key={to} to={`/admin/${to}`} end data-testid={`admin-nav-${to || 'overview'}`}>{l}</NavLink>)}</nav><div>
    <Routes>
      <Route index element={<Overview />} />
      <Route path="verification" element={<Verification />} />
      <Route path="users" element={<Users />} />
      <Route path="bookings" element={<ListView what="bookings" title="Bookings" cols={[['ref', 'Ref'], ['lead_name', 'Lead booker'], ['start_date', 'Start'], ['guests', 'Guests'], ['status', 'Status'], ['quote', 'Total', (q) => R(q.total_cents)]]} />} />
      <Route path="gigs" element={<ListView what="gigs" title="Gigs" cols={[['booking_ref', 'Booking'], ['kind', 'Kind'], ['slot', 'Slot'], ['start_date', 'Start'], ['status', 'Status'], ['share_cents', 'Share', money]]} />} />
      <Route path="sos" element={<ListView what="sos" title="SOS & Distress alerts" cols={[['at', 'Time', t], ['kind', 'Type', (k) => k || 'SOS'], ['booking_ref', 'Booking'], ['tourist_name', 'Tourist'], ['channels', 'Channels'], ['status', 'Status'], ['responder', 'Responder'], ['note', 'Message'], ['incident_notes', 'Notes', (n) => (n || []).map((x) => x.text).join('; ')]]} />} />
      <Route path="finance" element={<FinanceReport />} />
      <Route path="communities" element={<Communities />} />
      <Route path="catalog" element={<ListView what="price-requests" title="Price change requests" cols={[['listing_name', 'Listing'], ['old_cents', 'Old', money], ['new_cents', 'New', money], ['reason', 'Reason'], ['status', 'Status']]} actions={decideBtn((r) => `/admin/price-requests/${r.id}/decide`)} />} />
      <Route path="reviews" element={<ListView what="reviews" title="Reviews" cols={[['target_name', 'About'], ['rating', 'Rating'], ['text', 'Text'], ['reviewer_name', 'Shown as'], ['removed', 'Removed']]}
        actions={(r, act) => !r.removed && <button className="btn small ghost" onClick={() => { const text = window.prompt('Reason for removal'); text && act(() => api(`/admin/reviews/${r.id}/remove`, { method: 'POST', body: { text } }), 'Removed and logged.'); }}>Remove</button>} />} />
      <Route path="operator-feedback" element={<ListView what="operator-feedback" title="Operator feedback" cols={[['at', 'Time', t], ['operator_name', 'Operator'], ['booking_ref', 'Booking'], ['rating', 'Rating'], ['tourist_name', 'From'], ['text', 'Feedback']]} />} />
      <Route path="feedback" element={<ListView what="feedback" title="App feedback" cols={[['at', 'Time', t], ['role', 'From'], ['text', 'Text']]} />} />
      <Route path="popia" element={<ListView what="popia" title="POPIA requests" cols={[['at', 'Time', t], ['user_name', 'Person'], ['kind', 'Kind'], ['detail', 'Detail'], ['status', 'Status']]} actions={decideBtn((r) => `/admin/popia/${r.id}/resolve`)} />} />
      <Route path="outbox" element={<ListView what="outbox" title="Email and WhatsApp log" cols={[['at', 'Time', t], ['channel', 'Channel'], ['to', 'To'], ['subject', 'Subject'], ['status', 'Status'], ['error', 'Detail']]} />} />
      <Route path="audit" element={<ListView what="audit" title="Audit log" cols={[['at', 'Time', t], ['actor', 'Who'], ['action', 'Action'], ['detail', 'Detail']]} />} />
      <Route path="media" element={<Media />} />
      <Route path="admins" element={<Admins />} />
    </Routes></div></div>;
}
