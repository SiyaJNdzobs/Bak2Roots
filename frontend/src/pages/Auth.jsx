import React, { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, fmt, fileUrl } from '../api';
import { useAuth, homeFor } from '../App.jsx';
import { useData } from './Public.jsx';

export function Field({ label, testid, ...p }) {
  if (p.type !== 'textarea') return <label>{label}<input {...p} data-testid={testid} /></label>;
  return <label>{label}<textarea rows={3} {...p} data-testid={testid} />
    <VoiceButton testid={`${testid}-voice`} onText={(t) => p.onChange({ target: { value: [p.value, t].filter(Boolean).join(' '), type: 'textarea' } })} /></label>;
}

export function VoiceButton({ onText, testid }) {
  const [state, setState] = useState(''); const rec = useRef(null);
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); const chunks = [];
      const mr = new MediaRecorder(stream); rec.current = mr;
      mr.ondataavailable = (e) => chunks.push(e.data);
      mr.onstop = async () => { stream.getTracks().forEach((t) => t.stop()); setState('Writing it down');
        const fd = new FormData(); fd.append('file', new Blob(chunks, { type: 'audio/webm' }), 'note.webm');
        try { const d = await api('/voice/transcribe', { method: 'POST', form: fd }); onText(d.text); setState(''); } catch (x) { setState(x.message); } };
      mr.start(); setState('Recording');
    } catch { setState('Microphone not available'); }
  };
  const stop = () => rec.current && rec.current.state === 'recording' && rec.current.stop();
  return <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', marginTop: 6, fontWeight: 400 }}>
    <button type="button" className="btn small ghost" onClick={state === 'Recording' ? stop : start} data-testid={testid}>{state === 'Recording' ? 'Stop and use voice note' : 'Speak instead of typing'}</button>
    {state && state !== 'Recording' && <span className="muted">{state}</span>}{state === 'Recording' && <span className="mono" style={{ color: 'var(--bad)' }}>Recording</span>}</span>;
}

export function ListenButton({ text, testid }) {
  const [busy, setBusy] = useState(false); const audio = useRef(null);
  const play = async () => {
    if (audio.current) { audio.current.paused ? audio.current.play() : audio.current.pause(); return; }
    setBusy(true);
    try { const r = await fetch(`${process.env.REACT_APP_BACKEND_URL}/api/voice/speak`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text.slice(0, 1500) }) });
      if (!r.ok) throw new Error(); audio.current = new Audio(URL.createObjectURL(await r.blob())); audio.current.play(); } catch { alert('Audio is not available right now.'); } finally { setBusy(false); }
  };
  return <button type="button" className="btn small ghost" onClick={play} disabled={busy} data-testid={testid}>{busy ? 'Preparing audio' : 'Listen'}</button>;
}

export function Login() {
  const [f, setF] = useState({ email: '', password: '' }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const { setUser } = useAuth(); const nav = useNavigate(); const [sp] = useSearchParams();
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const d = await api('/auth/login', { method: 'POST', body: { email: f.email.trim().toLowerCase(), password: f.password } }); setUser(d.user); nav(d.user.must_change_password ? '/change-password' : sp.get('next') || homeFor(d.user)); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="wrap fade"><section style={{ maxWidth: 460 }}>
      <h1 style={{ fontSize: '2.8rem' }}>Log in</h1>
      <form onSubmit={submit} autoComplete="on">
        <Field label="Email" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} testid="login-email-input" autoComplete="username" />
        <Field label="Password" type="password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} testid="login-password-input" autoComplete="current-password" />
        {err && <div className="err" data-testid="login-error">{err}</div>}
        <p><button className="btn" disabled={busy} data-testid="login-submit-btn">{busy ? 'Checking' : 'Log in'}</button></p>
      </form>
      <p className="muted">Forgot your password? Contact support to reset it. New here? <Link to="/signup">Create an account</Link></p>
    </section></div>
  );
}

const ROLES = [['tourist', 'Tourist', 'Book and travel. Your account is live straight away.'], ['guide', 'Tour guide', 'Accept gigs and guide groups. Verified by an admin.'],
  ['security', 'Security', 'Escort groups and respond to SOS alerts. PSIRA required.'], ['operator', 'Operator', 'List your stay, transport, activity or kitchen.']];

function Tier2GroupQr({ community = 'Port Shepstone' }) {
  const [communities] = useData('/communities');
  const match = communities?.find((c) => c.name === community) || communities?.[0];
  const groupUrl = match?.whatsapp_group_url || '';
  const cname = match?.name || community;
  return (
    <div className="card tint" style={{ marginTop: 20 }} data-testid="tier2-wa-qr-card">
      <div className="kicker">Informal Operators (Tier 2)</div>
      <h3 style={{ marginTop: 4 }}>Join {cname} Informal Operators</h3>
      <p className="muted" style={{ fontSize: '.9rem', marginTop: 0 }}>
        Street-food cooks, artisans and informal operators join this WhatsApp group to receive visitor origin, arrival windows, estimated stop times and Google Maps routes — no personal guest details are ever shared.
      </p>
      {groupUrl ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
          <img
            src={fileUrl(`/communities/whatsapp-qr?community=${encodeURIComponent(cname)}`)}
            alt={`${cname} Informal Operators WhatsApp Group QR Code`}
            style={{ width: 156, height: 156, background: '#fff', padding: 8, border: '1.5px solid var(--line)' }}
            data-testid="tier2-wa-qr-img"
          />
          <div>
            <p style={{ margin: '0 0 10px' }}><b>Scan with your phone camera</b> or tap below to join:</p>
            <a className="btn small" href={groupUrl} target="_blank" rel="noreferrer" data-testid="tier2-wa-join-btn">Join {cname} Informal Operators</a>
          </div>
        </div>
      ) : (
        <p className="muted" style={{ marginBottom: 0 }}>Invite QR code coming soon. Ask your community coordinator for the current {cname} Informal Operators group link.</p>
      )}
    </div>
  );
}

export function Signup() {
  const { role } = useParams();
  if (!role) return (
    <div className="wrap fade"><section><div className="kicker">Step 1</div><h1 style={{ fontSize: '3rem' }}>Who are you joining as?</h1>
      <div className="grid2">{ROLES.map(([k, t, d], i) => <div key={k}>
        <Link to={`/signup/${k}`} className="card" style={{ display: 'block', textDecoration: 'none' }} data-testid={`signup-role-${k}`}>
          <div className="num">0{i + 1}</div><h3>{t}</h3><p className="muted">{d}</p>
        </Link>
        {k === 'operator' && <Tier2GroupQr />}
      </div>)}</div>
      <p className="muted" style={{ marginTop: 18 }}>Admin accounts are never created here.</p></section></div>);
  return <SignupForm role={role.toUpperCase()} />;
}

function defaultBaselineMonths() {
  const out = [];
  const d = new Date();
  d.setDate(1);
  for (let i = 6; i >= 1; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const key = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
    const label = m.toLocaleString('en-ZA', { month: 'short', year: 'numeric' });
    out.push({ month: key, label, revenue_rands: '', bookings: '', foot_traffic: '' });
  }
  return out;
}

const ROLE_DOCS = {
  GUIDE: ['ID_COPY', 'POLICE_CLEARANCE', 'GUIDE_REGISTRATION', 'FIRST_AID', 'PROOF_OF_ADDRESS'],
  SECURITY: ['ID_COPY', 'POLICE_CLEARANCE', 'PSIRA_CERTIFICATE', 'FIRST_AID', 'PROOF_OF_ADDRESS'],
  OPERATOR: ['BUSINESS_REGISTRATION', 'TAX_CLEARANCE', 'PUBLIC_LIABILITY', 'PROOF_OF_ADDRESS'],
};
const NO_EXPIRY_DOCS = new Set(['ID_COPY', 'PROOF_OF_ADDRESS', 'BUSINESS_REGISTRATION']);
const docLabel = (t) => t.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bId\b/g, 'ID').replace(/\bPsira\b/g, 'PSIRA');

function SignupForm({ role }) {
  const [terms] = useData(`/terms/${role}`, [role]);
  const [communities] = useData('/communities');
  const [f, setF] = useState({ first_name: '', last_name: '', email: '', phone: '', password: '', gender: '', languages: 'English', bio: '', business_name: '', category: 'ACCOMMODATION', community: 'Port Shepstone', address: '', price_rands: '',
    bank_name: '', account_number: '', account_name: '', accept_terms: false, popia_consent: false });
  const [baseline, setBaseline] = useState(defaultBaselineMonths);
  const [docFiles, setDocFiles] = useState({});
  const [docExpiries, setDocExpiries] = useState({});
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [addrCheck, setAddrCheck] = useState(null); const [checking, setChecking] = useState(false); const { setUser } = useAuth(); const nav = useNavigate();
  const s = (k) => (e) => { setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }); if (k === 'address' || k === 'community') setAddrCheck(null); };
  const setBase = (idx, k, val) => setBaseline((prev) => prev.map((row, i) => (i === idx ? { ...row, [k]: val } : row)));
  const baseTotalRev = baseline.reduce((a, x) => a + (Number(x.revenue_rands) || 0), 0);
  const baseTotalBookings = baseline.reduce((a, x) => a + (Number(x.bookings) || 0), 0);
  const hasAnyTraffic = baseline.some((x) => x.foot_traffic !== '');
  const baseTotalTraffic = hasAnyTraffic ? baseline.reduce((a, x) => a + (Number(x.foot_traffic) || 0), 0) : null;
  const checkAddr = async () => {
    setChecking(true); setAddrCheck(null);
    try { const r = await api('/verify-address', { method: 'POST', body: { address: f.address, community: f.community || communities?.[0]?.name || 'Port Shepstone' } }); setAddrCheck(r); }
    catch (x) { setAddrCheck({ ok: false, message: x.message }); } finally { setChecking(false); }
  };
  const provider = role !== 'TOURIST';
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    const body = { role, first_name: f.first_name.trim(), last_name: f.last_name.trim(), email: f.email.trim().toLowerCase(), phone: f.phone.trim(), password: f.password, gender: f.gender, bio: f.bio,
      languages: f.languages.split(',').map((x) => x.trim()).filter(Boolean), business_name: f.business_name, category: f.category,
      community: f.community || communities?.[0]?.name || 'Port Shepstone', address: f.address,
      price_rands: Number(f.price_rands || 0), accept_terms: f.accept_terms, popia_consent: f.popia_consent, terms_version: terms?.version,
      baseline_months: role === 'OPERATOR' ? baseline.map((m) => ({
        month: m.month,
        revenue_rands: Math.max(0, Number(m.revenue_rands || 0)),
        bookings: Math.max(0, Math.round(Number(m.bookings || 0))),
        foot_traffic: m.foot_traffic === '' ? null : Math.max(0, Math.round(Number(m.foot_traffic))),
      })) : [],
      bank: provider ? { bank_name: f.bank_name, account_number: f.account_number, account_name: f.account_name } : null };
    try {
      const d = await api('/auth/register', { method: 'POST', body });
      setUser(d.user);
      if (provider) {
        const chosen = Object.entries(docFiles).filter(([, file]) => !!file);
        for (const [docType, file] of chosen) {
          const fd = new FormData();
          fd.append('doc_type', docType);
          fd.append('expires_at', docExpiries[docType] || '');
          fd.append('file', file);
          try { await api('/documents', { method: 'POST', form: fd }); } catch { /* User can re-upload on /pending */ }
        }
      }
      nav(homeFor(d.user));
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="wrap fade"><section className="split">
      <form onSubmit={submit} data-testid="signup-form">
        <div className="kicker">Step 2, {role.toLowerCase()} sign-up</div><h1 style={{ fontSize: '2.6rem' }}>Your details</h1>
        <div className="grid2"><Field label="First name" required value={f.first_name} onChange={s('first_name')} placeholder="Thandi" testid="signup-first-name" />
          <Field label="Surname" required value={f.last_name} onChange={s('last_name')} placeholder="Nkosi" testid="signup-last-name" /></div>
        <Field label="Email" type="email" required value={f.email} onChange={s('email')} placeholder="you@example.co.za" testid="signup-email" />
        <Field label="WhatsApp number" required value={f.phone} onChange={s('phone')} placeholder="+27 82 123 4567" testid="signup-phone" />
        <Field label="Password (10 or more characters, letters and numbers)" type="password" required value={f.password} onChange={s('password')} placeholder="At least 10 characters" testid="signup-password" autoComplete="new-password" />
        <label>Gender (optional)<select value={f.gender} onChange={s('gender')} data-testid="signup-gender"><option value="">Prefer not to say</option><option>Female</option><option>Male</option><option>Other</option></select></label>
        {role === 'GUIDE' && <Field label="Languages you guide in, separated by commas" value={f.languages} onChange={s('languages')} placeholder="English, Afrikaans, isiXhosa" testid="signup-languages" />}
        {role === 'OPERATOR' && <>
          <div className="community-pick">
            <label htmlFor="op-community">Select your community (required)</label>
            <select id="op-community" required value={f.community} onChange={s('community')} data-testid="signup-community">
              {(communities?.length ? communities : [{ id: 'ps', name: 'Port Shepstone', province: 'KwaZulu-Natal' }]).map((c) => <option key={c.id} value={c.name}>{c.name} ({c.province})</option>)}
            </select>
            <p className="muted" style={{ fontSize: '.82rem', margin: '6px 0 0' }}>Your street address is verified against this community area before sign-up is accepted.</p>
          </div>
          <Field label="Business name" required value={f.business_name} onChange={s('business_name')} placeholder="South Coast Heritage Guesthouse" testid="signup-business-name" />
          <label>Category<select value={f.category} onChange={s('category')} data-testid="signup-category">{['TRANSPORT', 'ACCOMMODATION', 'ADVENTURE', 'CULTURAL', 'ENTERTAINMENT', 'DINING', 'NIGHTLIFE'].map((c) => <option key={c}>{c}</option>)}</select></label>
          <Field label="Business street address" required value={f.address} onChange={s('address')} placeholder="12 Marine Drive, Port Shepstone, 4240" testid="signup-address" />
          <p style={{ marginTop: 6 }}><button type="button" className="btn small ghost" disabled={checking || f.address.trim().length < 5} onClick={checkAddr} data-testid="verify-address-btn">{checking ? 'Checking on map...' : 'Verify address on Google Maps'}</button></p>
          {addrCheck && <div className={addrCheck.ok ? 'okmsg' : 'err'} data-testid="address-check-result">
            <b>{addrCheck.message}</b>
            {addrCheck.lat != null && <div className="mono" style={{ fontSize: '.82rem', marginTop: 4 }}>Lat: {addrCheck.lat} &nbsp; Lng: {addrCheck.lng}</div>}
            {addrCheck.map_embed_url && <iframe title="Verified location" src={addrCheck.map_embed_url} style={{ width: '100%', height: 200, border: '1px solid var(--line)', marginTop: 8 }} loading="lazy" />}
          </div>}
          <p className="muted" style={{ fontSize: '.85rem', marginTop: 4 }}>We verify that your address sits inside your chosen community to protect travellers from scams. Sign-up is declined if it falls outside the boundary.</p>
          <Field label="Starting price in rand" type="number" required value={f.price_rands} onChange={s('price_rands')} placeholder="850" testid="signup-price" />
          <div className="card tint" style={{ marginTop: 18, marginBottom: 12 }} data-testid="signup-baseline-section">
            <div className="kicker">Past 6 Months Business Records</div>
            <h3 style={{ marginTop: 4, marginBottom: 6 }}>Your last 6 months before Bak2Roots</h3>
            <p className="muted" style={{ fontSize: '.85rem', marginTop: 0 }}>
              Record your previous 6 months of revenue, bookings and foot traffic (if tracked). This baseline helps measure your business growth after 6 months on the platform.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Revenue (R)</th>
                    <th>Bookings</th>
                    <th>Foot traffic (optional)</th>
                  </tr>
                </thead>
                <tbody>
                  {baseline.map((m, i) => (
                    <tr key={m.month}>
                      <td style={{ whiteSpace: 'nowrap' }}><b>{m.label}</b></td>
                      <td><input type="number" min="0" step="0.01" required placeholder="0" value={m.revenue_rands} onChange={(e) => setBase(i, 'revenue_rands', e.target.value)} data-testid={`baseline-rev-${i}`} style={{ minWidth: 96 }} /></td>
                      <td><input type="number" min="0" step="1" required placeholder="0" value={m.bookings} onChange={(e) => setBase(i, 'bookings', e.target.value)} data-testid={`baseline-bookings-${i}`} style={{ minWidth: 74 }} /></td>
                      <td><input type="number" min="0" step="1" placeholder="Optional" value={m.foot_traffic} onChange={(e) => setBase(i, 'foot_traffic', e.target.value)} data-testid={`baseline-traffic-${i}`} style={{ minWidth: 82 }} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mono" style={{ fontSize: '.84rem', marginBottom: 0, marginTop: 10 }} data-testid="baseline-totals">
              6-month total — Revenue: <b>R{baseTotalRev.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b> &nbsp;|&nbsp; Bookings: <b>{baseTotalBookings}</b>{baseTotalTraffic !== null ? <> &nbsp;|&nbsp; Foot traffic: <b>{baseTotalTraffic}</b></> : ''}
            </p>
          </div>
        </>}
        {provider && <><Field label="Short bio" type="textarea" value={f.bio} onChange={s('bio')} placeholder="Tell travellers about yourself" testid="signup-bio" />
          <div className="card tint" style={{ marginTop: 22, marginBottom: 18 }} data-testid="signup-docs-section">
            <div className="kicker">Verification Documents</div>
            <h3 style={{ marginTop: 4, marginBottom: 6 }}>Upload your required documents</h3>
            <p className="muted" style={{ fontSize: '.85rem', marginTop: 0 }}>
              Attach PDF, JPG or PNG copies (under 10 MB each) now so an admin can verify your account faster, or finish uploading on the next screen.
            </p>
            <div className="list">
              {(ROLE_DOCS[role] || []).map((dt) => (
                <div className="row" key={dt} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <b>{docLabel(dt)}</b>
                    {docFiles[dt] && <span className="tag ok">{docFiles[dt].name}</span>}
                  </div>
                  <div className="grid2" style={{ gap: 10 }}>
                    <label style={{ fontSize: '.82rem' }}>File (PDF, JPG, PNG)
                      <input type="file" accept=".pdf,.jpg,.jpeg,.png" data-testid={`signup-doc-${dt.toLowerCase()}`} onChange={(e) => setDocFiles((prev) => ({ ...prev, [dt]: e.target.files?.[0] || null }))} />
                    </label>
                    {!NO_EXPIRY_DOCS.has(dt) && (
                      <label style={{ fontSize: '.82rem' }}>Expiry date (optional)
                        <input type="date" value={docExpiries[dt] || ''} onChange={(e) => setDocExpiries((prev) => ({ ...prev, [dt]: e.target.value }))} />
                      </label>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <h3 style={{ marginTop: 26 }}>Payout account</h3><p className="muted">Sent straight to Paystack to create your payout recipient. Bak2Roots never stores bank details.</p>
          <Field label="Bank" required value={f.bank_name} onChange={s('bank_name')} placeholder="Capitec" testid="signup-bank-name" />
          <div className="grid2"><Field label="Account number" required value={f.account_number} onChange={s('account_number')} placeholder="Digits only" testid="signup-account-number" />
            <Field label="Account holder" required value={f.account_name} onChange={s('account_name')} placeholder="Name on the account" testid="signup-account-name" /></div></>}
        <label className="check"><input type="checkbox" checked={f.accept_terms} onChange={s('accept_terms')} data-testid="signup-accept-terms" /> I accept the {role.toLowerCase()} terms, version {terms?.version}.</label>
        <label className="check"><input type="checkbox" checked={f.popia_consent} onChange={s('popia_consent')} data-testid="signup-popia-consent" /> I have read the POPIA notice and agree to Bak2Roots processing my details for this purpose.</label>
        {err && <div className="err" data-testid="signup-error">{err}</div>}
        <p><button className="btn" disabled={busy} data-testid="signup-submit-btn">{busy ? 'Verifying details...' : 'Continue'}</button></p>
      </form>
      <aside className="summary"><div className="kicker">Terms, version {terms?.version}</div><p style={{ fontSize: '.92rem' }}>{terms?.body}</p>
        <p className="muted" style={{ fontSize: '.85rem' }}>We never ask for race, background, ID or passport numbers.</p>
        {role === 'OPERATOR' && <Tier2GroupQr community={f.community} />}
      </aside>
    </section></div>
  );
}

export function ChangePassword() {
  const [f, setF] = useState({ current: '', new: '', confirm: '' }); const [err, setErr] = useState('');
  const { setUser } = useAuth(); const nav = useNavigate();
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    if (f.new !== f.confirm) return setErr('The new passwords do not match.');
    try { const d = await api('/auth/change-password', { method: 'POST', body: { current: f.current, new: f.new } }); setUser(d.user); nav(homeFor(d.user)); } catch (x) { setErr(x.message); }
  };
  return <div className="wrap fade"><section style={{ maxWidth: 460 }}><h1 style={{ fontSize: '2.6rem' }}>Set your own password</h1><p className="muted">Please choose a new personal password to continue.</p>
    <form onSubmit={submit}><Field label="Current password" type="password" required value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} testid="cp-current" />
      <Field label="New password" type="password" required value={f.new} onChange={(e) => setF({ ...f, new: e.target.value })} testid="cp-new" autoComplete="new-password" />
      <Field label="Repeat new password" type="password" required value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} testid="cp-confirm" autoComplete="new-password" />
      {err && <div className="err" data-testid="cp-error">{err}</div>}<p><button className="btn" data-testid="cp-submit-btn">Save password</button></p></form></section></div>;
}

export function Pending() {
  const { user } = useAuth(); const [d, load] = useData('/documents'); const [type, setType] = useState(''); const [exp, setExp] = useState(''); const [msg, setMsg] = useState(''); const [isErr, setIsErr] = useState(false); const [busy, setBusy] = useState(false);
  const upload = async (e) => {
    e.preventDefault(); setMsg(''); setIsErr(false); setBusy(true);
    const fd = new FormData();
    const chosenType = type || d.missing?.[0] || d.required[0];
    fd.append('doc_type', chosenType);
    fd.append('expires_at', exp);
    fd.append('file', e.target.file.files[0]);
    try {
      await api('/documents', { method: 'POST', form: fd });
      setMsg(`${docLabel(chosenType)} uploaded. An admin will review it.`);
      setExp('');
      e.target.reset();
      load();
    } catch (x) {
      setIsErr(true);
      setMsg(x.message);
    } finally {
      setBusy(false);
    }
  };
  if (!d) return <div className="wrap"><p>Loading</p></div>;
  const activeType = type || d.missing?.[0] || d.required[0];
  return <div className="wrap fade"><section className="split"><div>
    <div className="kicker">Account status: {user.status.replace('_', ' ').toLowerCase()}</div><h1 style={{ fontSize: '2.6rem' }}>Your documents</h1>
    <p className="muted">{user.status !== 'ACTIVE' ? 'An admin checks every document remotely. When all are approved your account becomes active and you are notified.' : 'Your account is active. You can upload renewals or updated copies anytime below.'}</p>
    <div className="list">{d.documents.filter((x) => x.status !== 'SUPERSEDED').map((x) => <div className="row" key={x.id} data-testid="doc-row">
      <span>
        <b>{docLabel(x.doc_type)}</b>
        {x.filename && !x.demo && <span className="muted"> — {x.filename}</span>}
        {x.expires_at && <span className="muted"> • expires {x.expires_at.slice(0, 10)}</span>}
        {x.reason && <span className="muted"> ({x.reason})</span>}
      </span>
      <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {x.has_file && <a className="btn small ghost" href={fileUrl(`/documents/${x.id}/file`)} target="_blank" rel="noreferrer">View</a>}
        <span className={`tag ${x.status === 'APPROVED' ? 'ok' : x.status === 'PENDING' ? 'warn' : 'bad'}`}>{x.status}</span>
      </span>
    </div>)}
      {d.missing.map((m) => <div className="row" key={m}>
        <span><b>{docLabel(m)}</b></span>
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn small ghost" onClick={() => setType(m)}>Select</button>
          <span className="tag bad">Missing</span>
        </span>
      </div>)}</div></div>
    <form className="summary" onSubmit={upload}><h3>Upload or renew</h3>
      <label>Document<select value={activeType} onChange={(e) => setType(e.target.value)} data-testid="doc-type-select">{d.required.map((r) => <option key={r} value={r}>{docLabel(r)}</option>)}</select></label>
      <Field label="Expiry date (if it has one)" type="date" value={exp} onChange={(e) => setExp(e.target.value)} testid="doc-expiry-input" />
      <label>File (PDF, JPG or PNG, under 10 MB)<input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" required data-testid="doc-file-input" /></label>
      {msg && <div className={isErr ? 'err' : 'okmsg'}>{msg}</div>}<p><button className="btn" disabled={busy} data-testid="doc-upload-btn">{busy ? 'Uploading...' : 'Upload document'}</button></p></form></section></div>;
}
