import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmt, CATS, catName } from '../api';
import { useAuth } from '../App.jsx';
import { useData } from './Public.jsx';
import { Field } from './Auth.jsx';
import { OperatorFeedbackCard } from './Tourist.jsx';

export function Notifications() {
  const [n] = useData('/notifications'); const { refresh } = useAuth();
  React.useEffect(() => { if (n) refresh(); }, [n]);
  return <div className="wrap fade"><section style={{ maxWidth: 760 }}><h1 style={{ fontSize: '2.8rem' }}>Alerts</h1>
    <div className="list">{n?.map((x) => <div className="row" key={x.id} data-testid="notification-item"><span><b>{x.title}</b><br />{x.body}<br /><span className="muted mono">{fmt(x.at)}</span></span>{x.link && <Link className="btn small ghost" to={x.link}>Open</Link>}</div>)}
      {n && !n.length && <p className="muted">Nothing yet.</p>}</div></section></div>;
}

export function Profile() {
  const { user, refresh } = useAuth();
  const [f, setF] = useState({
    email: user.email || '',
    phone: user.phone || '',
    bio: user.bio || '',
    languages: (user.languages || []).join(', '),
    preferences: user.preferences || [],
  });
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [reqs, loadReqs] = useData('/me/data-requests'); const [dr, setDr] = useState({ kind: 'CORRECTION', detail: '' }); const [fb, setFb] = useState('');
  const act = async (fn, ok) => { setMsg(''); setErr(''); try { await fn(); setMsg(ok); refresh(); loadReqs(); } catch (x) { setErr(x.message); } };
  const togglePref = (cat) => setF((prev) => ({
    ...prev,
    preferences: prev.preferences.includes(cat) ? prev.preferences.filter((x) => x !== cat) : [...prev.preferences, cat],
  }));
  const exportData = async () => { const d = await api('/me/export'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = 'my-bak2roots-data.json'; a.click(); };
  return <div className="wrap fade"><section className="split"><div>
    <div className="kicker">{user.role.toLowerCase()} {user.admin_level === 'MASTER' && 'master admin'}</div><h1 style={{ fontSize: '2.8rem' }}>{user.first_name} {user.last_name}</h1>
    <Field label="Email address" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} testid="profile-email" />
    <Field label="Cell / WhatsApp number" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} testid="profile-phone" />
    {user.role !== 'TOURIST' && <Field label="Bio" type="textarea" value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} testid="profile-bio" />}
    {user.role === 'GUIDE' && <Field label="Languages" value={f.languages} onChange={(e) => setF({ ...f, languages: e.target.value })} testid="profile-languages" />}
    <label>Preferences (what {user.community || 'the community'} offers)</label>
    <div className="chips" data-testid="profile-preferences">
      {CATS.map((c) => <button key={c} type="button" className={`chip ${f.preferences.includes(c) ? 'on' : ''}`} onClick={() => togglePref(c)}>{catName(c)}</button>)}
    </div>
    <p><button className="btn" onClick={() => act(() => api('/me', { method: 'PATCH', body: { email: f.email, phone: f.phone || null, bio: f.bio, languages: f.languages.split(',').map((x) => x.trim()).filter(Boolean), preferences: f.preferences } }), 'Your details and preferences have been saved.')} data-testid="profile-save-btn">Save changes</button> <Link className="btn ghost" to="/change-password">Change password</Link></p>
    {msg && <div className="okmsg" data-testid="profile-msg">{msg}</div>}
    {err && <div className="err">{err}</div>}
    <h3 style={{ marginTop: 30 }}>App feedback</h3>
    <Field label="Your idea" type="textarea" value={fb} onChange={(e) => setFb(e.target.value)} testid="feedback-text" />
    <button className="btn small ghost" onClick={() => act(() => api('/feedback', { method: 'POST', body: { text: fb } }), 'Thank you for your feedback.')} data-testid="feedback-submit-btn">Send</button>
    {user.role === 'TOURIST' && <OperatorFeedbackCard />}
  </div>
    <aside className="summary" data-testid="popia-panel"><div className="kicker">Your information, POPIA</div>
      <p>Download everything we hold about you, or ask us to correct or anonymise it. Accounts are never deleted, so bookings and payouts stay accurate.</p>
      <button className="btn small" onClick={exportData} data-testid="popia-export-btn">Download my data</button>
      <label>Request<select value={dr.kind} onChange={(e) => setDr({ ...dr, kind: e.target.value })} data-testid="popia-kind-select"><option value="ACCESS">Access</option><option value="CORRECTION">Correction</option><option value="ANONYMISATION">Anonymisation</option></select></label>
      <Field label="Details" value={dr.detail} onChange={(e) => setDr({ ...dr, detail: e.target.value })} testid="popia-detail" />
      <button className="btn small ghost" onClick={() => act(() => api('/me/data-requests', { method: 'POST', body: dr }), 'Request sent to the compliance officer.')} data-testid="popia-request-btn">Send request</button>
      {reqs?.map((r) => <div className="row" key={r.id}><span>{r.kind.toLowerCase()}</span><span className="tag">{r.status}</span></div>)}</aside></section></div>;
}
