import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, R, CATS, catName, unitName, fileUrl, fmt, src } from '../api';
import { useAuth } from '../App.jsx';
import { useData, DRONE_IMG } from './Public.jsx';
import { Field, ListenButton } from './Auth.jsx';

const getPlan = () => JSON.parse(localStorage.getItem('b2r_plan') || '{"guests":2,"days":3,"items":[],"pairs":1}');

export function Plan() {
  const [p, setP] = useState(getPlan); const [cat, setCat] = useState('TRANSPORT'); const [q, setQ] = useState(null); const [err, setErr] = useState('');
  const [list] = useData(`/catalog?category=${cat}`, [cat]); const { user } = useAuth(); const nav = useNavigate(); const [saved, setSaved] = useState('');
  useEffect(() => { localStorage.setItem('b2r_plan', JSON.stringify(p)); if (!p.items.length) return setQ(null);
    api('/quote', { method: 'POST', body: { guests: +p.guests, days: +p.days, start_date: p.start_date || null, items: p.items.map(({ listing_id, qty }) => ({ listing_id, qty })), pairs: +p.pairs } })
      .then((d) => { setQ(d); setErr(''); if (d.pairs !== +p.pairs) setP({ ...p, pairs: d.pairs }); }).catch((e) => setErr(e.message)); }, [JSON.stringify(p)]);
  const has = (id) => p.items.find((i) => i.listing_id === id);
  const toggle = (l) => { if (has(l.id)) return setP({ ...p, items: p.items.filter((i) => i.listing_id !== l.id) });
    const items = ['TRANSPORT', 'ACCOMMODATION'].includes(l.category) ? p.items.filter((i) => i.category !== l.category) : p.items;
    setP({ ...p, items: [...items, { listing_id: l.id, qty: 1, category: l.category }] }); };
  const setQty = (id, qty) => setP({ ...p, items: p.items.map((i) => (i.listing_id === id ? { ...i, qty: Math.max(1, qty) } : i)) });
  const saveDraft = async () => { if (!user) return nav('/login?next=/plan'); await api('/drafts', { method: 'POST', body: { ...p, guests: +p.guests, days: +p.days, pairs: +p.pairs, items: p.items.map(({ listing_id, qty }) => ({ listing_id, qty })) } }); setSaved('Draft saved to your account.'); };
  const minDate = new Date().toISOString().slice(0, 10);
  const ready = q && !q.issues.length && p.start_date && p.items.some((i) => i.category === 'ACCOMMODATION');
  return (
    <div className="wrap fade"><section className="split">
      <div>
        <div className="kicker">Package planner</div><h1 style={{ fontSize: '3rem' }}>Build your trip</h1>
        <div className="grid3">
          <Field label="Guests" type="number" min={1} max={30} value={p.guests} onChange={(e) => setP({ ...p, guests: e.target.value })} testid="plan-guests" />
          <Field label="Days" type="number" min={1} max={21} value={p.days} onChange={(e) => setP({ ...p, days: e.target.value })} testid="plan-days" />
          <Field label="Start date" type="date" min={minDate} value={p.start_date || ''} onChange={(e) => setP({ ...p, start_date: e.target.value })} testid="plan-start-date" />
        </div>
        <div className="tabs" style={{ marginTop: 24 }}>{CATS.map((c) => <button key={c} className={c === cat ? 'on' : ''} onClick={() => setCat(c)} data-testid={`plan-cat-${c.toLowerCase()}`}>{catName(c)}{p.items.some((i) => i.category === c) ? ' (added)' : ''}</button>)}</div>
        <div className="list">{list?.map((l) => {
          const small = l.seats_max && l.seats_max < +p.guests;
          return <div className="row" key={l.id} style={{ opacity: small ? .5 : 1 }}>
            <div className="item-meta" style={{ maxWidth: 540 }}>
              <img className="thumb" src={src(l.image) || DRONE_IMG} alt={l.name} loading="lazy" />
              <div>
                <b>{l.name}</b><br />
                <span className="muted">{l.address}{l.seats_max ? `. Seats ${l.seats_min} to ${l.seats_max}` : ''}{small ? '. Too few seats for your group' : ''}</span>
                {l.directions_url && <div><a className="dir-link" href={l.directions_url} target="_blank" rel="noreferrer">Directions in Google Maps</a></div>}
              </div>
            </div>
            <div className="row-end"><div className="mono">{R(l.price_cents)} {unitName(l.unit)}</div>
              <button className={`btn small ${has(l.id) ? '' : 'ghost'}`} disabled={small} onClick={() => toggle(l)} data-testid={`plan-toggle-${l.id}`}>{has(l.id) ? 'Remove' : 'Add'}</button></div></div>; })}</div>
        {q && <><h3 style={{ marginTop: 36 }}>Day by day</h3><div className="tl" data-testid="plan-days-view">{Array.from({ length: +p.days }, (_, d) => <div key={d}><b>Day {d + 1}</b>{' '}
          <span className="muted">{d === 0 ? 'Pickup and check-in, meet your guide and security. ' : ''}{q.lines.filter((l) => !['TRANSPORT', 'ACCOMMODATION'].includes(l.category)).filter((_, k) => k % +p.days === d).map((l) => l.name).join(', ') || 'Free time with your crew.'}{d === +p.days - 1 ? ' Check-out and return trip.' : ''}</span></div>)}</div></>}
      </div>
      <aside className="summary" data-testid="plan-summary"><div className="kicker">Your package</div>
        {!q && <p className="muted">Add a stay, transport and a few experiences.</p>}
        {q && <>{q.lines.map((l) => <div className="row" key={l.listing_id}>
          <div className="item-meta" style={{ gap: 10 }}>
            {l.image && <img className="thumb-sm" src={src(l.image)} alt={l.name} loading="lazy" />}
            <div>
              <span style={{ fontWeight: 700, fontSize: '.92rem' }}>{l.name}</span><br />
              <span className="muted" style={{ fontSize: '.82rem' }}>{l.label}</span>
              {l.directions_url && <div><a className="dir-link" href={l.directions_url} target="_blank" rel="noreferrer">Directions</a></div>}
              {['ADVENTURE', 'CULTURAL', 'DINING', 'NIGHTLIFE', 'ENTERTAINMENT'].includes(l.category) && <div style={{ marginTop: 4 }}><button className="btn small ghost" onClick={() => setQty(l.listing_id, l.qty - 1)}>less</button> <button className="btn small ghost" onClick={() => setQty(l.listing_id, l.qty + 1)}>more</button></div>}
            </div>
          </div>
          <span className="mono">{R(l.amount_cents)}</span></div>)}
          <div className="row"><span>Guide and security, {q.pairs} pair{q.pairs > 1 ? 's' : ''} <button className="btn small ghost" onClick={() => setP({ ...p, pairs: Math.max(q.min_pairs, +p.pairs - 1) })}>less</button> <button className="btn small ghost" onClick={() => setP({ ...p, pairs: Math.min(4, +p.pairs + 1) })}>more</button></span><span className="mono">{R(q.crew_listed_cents)}</span></div>
          <div className="row"><span>Service fee 11%</span><span className="mono">{R(q.tourist_fee_cents)}</span></div>
          <p className="price" data-testid="plan-total">{R(q.total_cents)}</p>
          {q.issues.map((i) => <div className="err" key={i}>{i}</div>)}</>}
        {err && <div className="err">{err}</div>}{saved && <div className="okmsg">{saved}</div>}
        {!p.start_date && q && <p className="muted">Choose a start date at least 72 hours away.</p>}
        <p><button className="btn" disabled={!ready} onClick={() => nav(user ? '/checkout' : '/login?next=/checkout')} data-testid="plan-continue-btn">Continue to booking</button> <button className="btn ghost small" onClick={saveDraft} data-testid="plan-save-draft-btn">Save draft</button></p>
      </aside>
    </section></div>
  );
}

export function Checkout() {
  const p = getPlan(); const { user } = useAuth(); const nav = useNavigate(); const [step, setStep] = useState(1); const [err, setErr] = useState('');
  const [a, setA] = useState({ mode: 'AIR', date: p.start_date, time: '10:00', place: 'King Shaka International Airport', eta_accommodation: '' });
  const [names, setNames] = useState(Array.from({ length: +p.guests }, (_, i) => (i === 0 ? `${user.first_name} ${user.last_name}` : '')));
  const [q, setQ] = useState(null);
  const confirm = async () => { setErr(''); try {
    const body = { guests: +p.guests, days: +p.days, start_date: p.start_date, pairs: +p.pairs, items: p.items.map(({ listing_id, qty }) => ({ listing_id, qty })), arrival: a, guest_names: names };
    const { ref } = await api('/bookings', { method: 'POST', body }); const pay = await api(`/payments/initialize/${ref}`, { method: 'POST', body: { callback_url: `${window.location.origin}/payment/callback` } });
    if (pay.authorization_url && pay.authorization_url.startsWith('/')) nav(pay.authorization_url); else window.location.href = pay.authorization_url;
  } catch (x) { setErr(x.message); } };
  useEffect(() => { if (step === 3) api('/quote', { method: 'POST', body: { guests: +p.guests, days: +p.days, start_date: p.start_date, items: p.items.map(({ listing_id, qty }) => ({ listing_id, qty })), pairs: +p.pairs } }).then(setQ); }, [step]);
  return <div className="wrap fade"><section style={{ maxWidth: 680 }}><div className="kicker">Step {step} of 3</div>
    {step === 1 && <><h1 style={{ fontSize: '2.6rem' }}>How are you arriving?</h1><p className="muted">Book your own flight first. We never ask for a flight number.</p>
      <div className="tabs">{['AIR', 'ROAD'].map((m) => <button key={m} className={a.mode === m ? 'on' : ''} onClick={() => setA({ ...a, mode: m, place: m === 'AIR' ? 'King Shaka International Airport' : '' })} data-testid={`arrival-${m.toLowerCase()}`}>{m === 'AIR' ? 'By air' : 'By road'}</button>)}</div>
      <div className="grid2"><Field label="Date" type="date" value={a.date} onChange={(e) => setA({ ...a, date: e.target.value })} testid="arrival-date" /><Field label="Time" type="time" value={a.time} onChange={(e) => setA({ ...a, time: e.target.value })} testid="arrival-time" /></div>
      <Field label={a.mode === 'AIR' ? 'Airport' : 'Pickup point'} value={a.place} onChange={(e) => setA({ ...a, place: e.target.value })} placeholder="Where the driver meets you" testid="arrival-place" />
      {a.mode === 'ROAD' && <Field label="Estimated arrival at accommodation" type="time" value={a.eta_accommodation} onChange={(e) => setA({ ...a, eta_accommodation: e.target.value })} testid="arrival-eta" />}
      <p><button className="btn" onClick={() => setStep(2)} data-testid="checkout-next-1">Continue</button></p></>}
    {step === 2 && <><h1 style={{ fontSize: '2.6rem' }}>Who is travelling?</h1><p className="muted">First name and surname of every guest, as on their ID. No ID numbers are stored.</p>
      {names.map((n, i) => <Field key={i} label={`Guest ${i + 1}`} value={n} onChange={(e) => setNames(names.map((x, k) => (k === i ? e.target.value : x)))} placeholder="First name and surname" testid={`guest-name-${i}`} />)}
      <p><button className="btn ghost" onClick={() => setStep(1)}>Back</button> <button className="btn" onClick={() => setStep(3)} data-testid="checkout-next-2">Continue</button></p></>}
    {step === 3 && q && <><h1 style={{ fontSize: '2.6rem' }}>Confirm and pay</h1>
      {q.lines.map((l) => <div className="row" key={l.listing_id}>
        <div className="item-meta">{l.image && <img className="thumb-sm" src={src(l.image)} alt={l.name} />}<span>{l.name}</span></div>
        <span className="mono">{R(l.amount_cents)}</span></div>)}
      <div className="row"><span>Guide and security</span><span className="mono">{R(q.crew_listed_cents)}</span></div><div className="row"><span>Service fee 11%</span><span className="mono">{R(q.tourist_fee_cents)}</span></div>
      <p className="price" data-testid="checkout-total">{R(q.total_cents)}</p>
      <div className="card tint">You can cancel only within 48 hours of paying. After that the booking cannot be cancelled. Your stay is held for 15 minutes while you pay.</div>
      {err && <div className="err" data-testid="checkout-error">{err}</div>}
      <p><button className="btn ghost" onClick={() => setStep(2)}>Back</button> <button className="btn" onClick={confirm} data-testid="pay-with-paystack-btn">Proceed to secure payment</button></p></>}
  </section></div>;
}

export function PaymentCallback() {
  const nav = useNavigate(); const [err, setErr] = useState(''); const done = useRef(false);
  useEffect(() => { if (done.current) return; done.current = true;
    const p = new URLSearchParams(window.location.search); const ref = p.get('reference') || p.get('trxref');
    api(`/payments/verify/${ref}`).then((d) => nav(`/bookings/${d.ref}`, { replace: true })).catch((x) => setErr(x.message)); }, []);
  return <div className="wrap"><section><h2>Confirming your payment</h2>{err && <div className="err">{err}</div>}</section></div>;
}

function StripeLogo({ size = 22, color = '#635BFF' }) {
  return (
    <svg height={size} viewBox="0 0 60 25" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Stripe">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M59.64 14.28C59.64 10.17 57.65 6.92 53.85 6.92C50.03 6.92 47.72 10.17 47.72 14.25C47.72 19.09 50.45 21.53 54.38 21.53C56.3 21.53 57.74 21.09 58.83 20.48V17.28C57.74 17.83 56.49 18.17 54.91 18.17C53.36 18.17 51.99 17.62 51.81 15.74H59.6C59.6 15.53 59.64 14.68 59.64 14.28ZM51.78 12.76C51.78 10.97 52.88 10.22 53.83 10.22C54.76 10.22 55.8 10.97 55.8 12.76H51.78ZM40.95 6.92C39.38 6.92 38.37 7.66 37.81 8.17L37.6 7.18H34.04V25L38.08 24.14L38.09 19.8C38.67 20.22 39.53 20.82 40.93 20.82C43.81 20.82 46.43 18.5 46.43 13.71C46.42 9.33 43.77 6.92 40.95 6.92ZM39.98 17.26C39.03 17.26 38.46 16.92 38.08 16.5L38.06 10.99C38.47 10.52 39.06 10.19 39.98 10.19C41.45 10.19 42.47 11.84 42.47 13.72C42.47 15.65 41.47 17.26 39.98 17.26ZM28.24 5.57L32.3 4.71V1.42L28.24 2.27V5.57ZM28.24 7.2H32.3V21.19H28.24V7.2ZM23.87 8.4L23.62 7.2H20.1V21.19H24.14V11.71C25.1 10.46 26.71 10.69 27.22 10.87V7.2C26.7 7 24.83 6.64 23.87 8.4ZM15.79 3.7L11.85 4.54L11.84 17.44C11.84 19.83 13.63 21.56 16.02 21.56C17.34 21.56 18.31 21.32 18.85 21.02V17.75C18.33 17.96 15.78 18.71 15.78 16.32V10.48H18.85V7.2H15.78L15.79 3.7ZM4.93 11.13C4.93 10.51 5.44 10.27 6.28 10.27C7.49 10.27 9.02 10.64 10.23 11.29V7.56C8.91 7.03 7.6 6.83 6.28 6.83C3.04 6.83 0.89 8.52 0.89 11.35C0.89 15.76 6.96 15.05 6.96 16.95C6.96 17.68 6.32 17.92 5.43 17.92C4.1 17.92 2.41 17.37 1.07 16.64V20.41C2.56 21.05 4.07 21.32 5.43 21.32C8.75 21.32 11.03 19.68 11.03 16.81C11.02 12.05 4.93 12.91 4.93 11.13Z"
        fill={color}
      />
    </svg>
  );
}

export function PaySim() {
  const { ref } = useParams(); const [b] = useData(`/bookings/${ref}`, [ref]); const { user } = useAuth(); const nav = useNavigate();
  const [email, setEmail] = useState(user?.email || '');
  const [card, setCard] = useState({ holder: '', number: '', expiry: '', cvv: '', country: 'South Africa' });
  const [state, setState] = useState(''); const [err, setErr] = useState('');

  if (!b) return <div className="stripe-page"><div className="stripe-shell"><p>Loading checkout…</p></div></div>;

  const formatCard = (val) => {
    const digits = val.replace(/\D/g, '').slice(0, 16);
    return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  };
  const formatExpiry = (val) => {
    const digits = val.replace(/\D/g, '').slice(0, 4);
    return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  };
  const validateCard = () => {
    const digits = card.number.replace(/\D/g, '');
    if (card.holder.trim().length < 2) return 'Enter the cardholder name.';
    if (digits.length < 13 || digits.length > 16) return 'Enter a 13 to 16 digit card number.';
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.expiry)) return 'Enter expiry date as MM/YY.';
    const [mm, yy] = card.expiry.split('/').map(Number);
    if (new Date(2000 + yy, mm, 0, 23, 59) < new Date()) return 'Please use a future expiry date.';
    if (!/^\d{3,4}$/.test(card.cvv)) return 'Enter the 3 or 4 digit CVC.';
    return '';
  };

  const completePayment = async (payMethod) => {
    setErr('');
    if (payMethod === 'CARD') {
      const msg = validateCard();
      if (msg) return setErr(msg);
    }
    const digits = card.number.replace(/\D/g, '');
    setState(payMethod === 'APPLE_PAY' ? 'Authorising Apple Pay…' : payMethod === 'GOOGLE_PAY' ? 'Authorising Google Pay…' : 'Processing payment…');
    try {
      await api(`/payments/sim/${ref}/pay`, {
        method: 'POST',
        body: { method: payMethod, last4: payMethod === 'CARD' ? digits.slice(-4) : '', holder: card.holder.trim() },
      });
      setState('Payment succeeded. Redirecting to Bak2Roots…');
      setTimeout(() => nav(`/bookings/${ref}`), 900);
    } catch (x) {
      setErr(x.message);
      setState('');
    }
  };

  return (
    <div className="stripe-page fade">
      <div className="stripe-topbar">
        <div className="stripe-topbar-inner">
          <Link to={`/bookings/${ref}`} className="stripe-back" data-testid="stripe-back-link">← Back to Bak2Roots</Link>
          <StripeLogo size={20} color="#635BFF" />
        </div>
      </div>

      <div className="stripe-shell">
        <div className="stripe-summary">
          <div className="stripe-merchant">
            <span className="stripe-merchant-badge">B2R</span>
            <div>
              <b style={{ fontSize: '1rem', display: 'block' }}>Bak2Roots</b>
              <span style={{ fontSize: '.82rem', color: '#697386' }}>Booking {b.ref}</span>
            </div>
          </div>
          <div style={{ fontSize: '.85rem', color: '#697386', fontWeight: 600 }}>Pay Bak2Roots</div>
          <div className="stripe-amount" data-testid="stripe-total">{R(b.quote.total_cents)}</div>
          <div style={{ fontSize: '.84rem', color: '#425466', marginBottom: 14 }}>{b.start_date} to {b.end_date} • {b.guests} guest{b.guests > 1 ? 's' : ''}</div>
          {b.quote.lines.map((l) => (
            <div className="stripe-line" key={l.listing_id}>
              <span>{l.name}<br /><span style={{ fontSize: '.78rem', color: '#697386' }}>{l.label}</span></span>
              <b style={{ whiteSpace: 'nowrap' }}>{R(l.amount_cents)}</b>
            </div>
          ))}
          <div className="stripe-line">
            <span>Verified Guide &amp; Security Crew</span>
            <b style={{ whiteSpace: 'nowrap' }}>{R(b.quote.crew_listed_cents)}</b>
          </div>
          <div className="stripe-line">
            <span>Service fee (11%)</span>
            <b style={{ whiteSpace: 'nowrap' }}>{R(b.quote.tourist_fee_cents)}</b>
          </div>
          <div className="stripe-line" style={{ fontSize: '1rem', fontWeight: 700, paddingTop: 14 }}>
            <span>Total due</span>
            <span>{R(b.quote.total_cents)}</span>
          </div>
        </div>

        <div className="stripe-form-card">
          <button type="button" className="stripe-wallet stripe-apple" onClick={() => completePayment('APPLE_PAY')} disabled={!!state} data-testid="apple-pay-btn">
            <svg width="16" height="19" viewBox="0 0 17 20" fill="currentColor" aria-hidden="true"><path d="M13.7 10.6c0-2.1 1.7-3.1 1.8-3.2-1-1.5-2.5-1.7-3.1-1.7-1.3-.1-2.6.8-3.2.8-.7 0-1.7-.8-2.8-.7-1.4 0-2.8.8-3.5 2.1-1.5 2.6-.4 6.5 1.1 8.6.7 1 1.6 2.2 2.7 2.2 1.1 0 1.5-.7 2.8-.7 1.3 0 1.6.7 2.8.7 1.2 0 1.9-1 2.6-2.1.8-1.2 1.2-2.4 1.2-2.4-.1 0-2.4-.9-2.4-3.5zM11.6 4.2c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 1.9-.5 2.5-1.2z" /></svg>
            Pay
          </button>
          <button type="button" className="stripe-wallet stripe-google" onClick={() => completePayment('GOOGLE_PAY')} disabled={!!state} data-testid="google-pay-btn">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
            Pay
          </button>

          <div className="stripe-divider">Or pay with card</div>

          <label className="stripe-label">Email</label>
          <input className="stripe-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" data-testid="stripe-email" />

          <label className="stripe-label">Card information</label>
          <div className="stripe-card-group">
            <input className="stripe-input" placeholder="1234 1234 1234 1234" inputMode="numeric" autoComplete="cc-number" value={card.number} onChange={(e) => setCard({ ...card, number: formatCard(e.target.value) })} data-testid="card-number" />
            <div className="stripe-card-row">
              <input className="stripe-input" placeholder="MM/YY" inputMode="numeric" autoComplete="cc-exp" value={card.expiry} onChange={(e) => setCard({ ...card, expiry: formatExpiry(e.target.value) })} data-testid="card-expiry" />
              <input className="stripe-input" placeholder="CVC" inputMode="numeric" autoComplete="cc-csc" value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, '').slice(0, 4) })} data-testid="card-cvv" />
            </div>
          </div>

          <label className="stripe-label">Cardholder name</label>
          <input className="stripe-input" placeholder="Full name on card" autoComplete="cc-name" value={card.holder} onChange={(e) => setCard({ ...card, holder: e.target.value })} data-testid="card-holder" />

          <label className="stripe-label">Country or region</label>
          <select className="stripe-select" value={card.country} onChange={(e) => setCard({ ...card, country: e.target.value })}>
            <option>South Africa</option>
            <option>United Kingdom</option>
            <option>United States</option>
            <option>Germany</option>
            <option>France</option>
            <option>Netherlands</option>
            <option>Australia</option>
            <option>Other</option>
          </select>

          {err && <div className="err" style={{ marginTop: 12 }}>{err}</div>}

          <button type="button" className="stripe-pay-btn" onClick={() => completePayment('CARD')} disabled={!!state} data-testid="pay-submit-btn">
            {state || `Pay ${R(b.quote.total_cents)}`}
          </button>
        </div>
      </div>

      <div className="stripe-footer">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>Powered by <StripeLogo size={14} color="#697386" /></span>
        <span>Terms</span>
        <span>Privacy</span>
      </div>
    </div>
  );
}

const tagFor = (s) => ({ PAID: 'ok', COMPLETED: 'ok', PENDING_PAYMENT: 'warn', CANCELLED: 'bad', EXPIRED: 'bad' }[s]);

export function OperatorFeedbackCard({ defaultOperator = '' }) {
  const [ops] = useData('/my-booked-operators');
  const [f, setF] = useState({ operator_id: defaultOperator, rating: 5, text: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { if (!f.operator_id && ops?.length) setF((prev) => ({ ...prev, operator_id: defaultOperator || ops[0].operator_id })); }, [ops, defaultOperator]);
  const submit = async (e) => {
    e.preventDefault(); setMsg(''); setErr('');
    if (!f.operator_id) return setErr('Select an operator first.');
    try {
      const match = ops?.find((o) => o.operator_id === f.operator_id);
      await api('/operator-feedback', { method: 'POST', body: { operator_id: f.operator_id, booking_ref: match?.booking_ref || '', rating: +f.rating, text: f.text } });
      setMsg('Thank you. Your operator feedback has been saved.');
      setF((prev) => ({ ...prev, text: '' }));
    } catch (x) { setErr(x.message); }
  };
  return (
    <form className="card" style={{ marginTop: 24 }} onSubmit={submit} data-testid="operator-feedback-form">
      <h3>Operator feedback</h3>
      {!ops?.length && <p className="muted">Book and experience an operator first to share feedback about them.</p>}
      {ops?.length > 0 && <>
        <label>Choose operator
          <select value={f.operator_id} onChange={(e) => setF({ ...f, operator_id: e.target.value })} data-testid="op-feedback-select">
            {ops.map((o) => <option key={o.operator_id} value={o.operator_id}>{o.name} ({catName(o.category)}) — {o.booking_ref}</option>)}
          </select>
        </label>
        <label>Rating
          <select value={f.rating} onChange={(e) => setF({ ...f, rating: +e.target.value })} data-testid="op-feedback-rating">
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}
          </select>
        </label>
        <Field label="Your feedback" type="textarea" required value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder="Share how your experience with this operator went" testid="op-feedback-text" />
        {msg && <div className="okmsg">{msg}</div>}
        {err && <div className="err">{err}</div>}
        <p style={{ marginBottom: 0 }}><button className="btn small" data-testid="op-feedback-submit">Send operator feedback</button></p>
      </>}
    </form>
  );
}

export function Bookings() {
  const [bs] = useData('/bookings'); const [drafts] = useData('/drafts');
  return <div className="wrap fade"><section><h1 style={{ fontSize: '3rem' }}>My trips</h1>
    <div className="list">{bs?.map((b) => <div className="row" key={b.ref} data-testid="booking-row"><span><Link to={`/bookings/${b.ref}`}><b className="mono">{b.ref}</b></Link> {b.start_date} to {b.end_date}, {b.guests} guests</span><span className={`tag ${tagFor(b.status)}`}>{b.status.replace('_', ' ')}</span></div>)}
      {bs && !bs.length && <p className="muted">No trips yet. <Link to="/plan">Plan one</Link></p>}</div>
    {drafts?.length > 0 && <><h3 style={{ marginTop: 32 }}>Saved drafts</h3>{drafts.map((d) => <div className="row" key={d.id}><span>{d.name}, {d.guests} guests, {d.days} days</span>
      <Link className="btn small ghost" to="/plan" onClick={() => localStorage.setItem('b2r_plan', JSON.stringify(d))}>Open draft</Link></div>)}</>}
    {bs?.some((b) => b.status === 'PAID' || b.status === 'COMPLETED') && <OperatorFeedbackCard />}
  </section></div>;
}

export function BookingDetail() {
  const { ref } = useParams(); const [b, load] = useData(`/bookings/${ref}`, [ref]); const [cp, setCp] = useState(null); const [msg, setMsg] = useState('');
  const [rv, setRv] = useState({ ratings: {}, text: '', show_name: true, app_feedback: '' });
  useEffect(() => { if (b?.status === 'PENDING_PAYMENT') { const t = setInterval(load, 3000); return () => clearInterval(t); } if (b?.status === 'PAID') api(`/bookings/${ref}/cancel-preview`).then(setCp).catch(() => {}); }, [b?.status]);
  if (!b) return <div className="wrap"><p>Loading</p></div>;
  const cancel = async () => { if (!window.confirm(`Cancel and receive ${R(cp.refund_cents)}?`)) return; await api(`/bookings/${ref}/cancel`, { method: 'POST' }); load(); };
  const review = async () => { try { await api(`/bookings/${ref}/review`, { method: 'POST', body: rv }); setMsg('Thank you. Your review is public.'); load(); } catch (x) { setMsg(x.message); } };
  const targets = [...b.quote.lines.map((l) => [l.operator_id, l.operator_name]), ...b.crew.filter((c) => c.id).map((c) => [c.id, c.name]), ['EXPERIENCE', 'Whole experience']];
  const priceLabel = b.status === 'CANCELLED' ? 'Cancelled' : b.status === 'EXPIRED' ? 'Expired' : b.status === 'PENDING_PAYMENT' ? 'Amount due' : 'Paid';
  return <div className="wrap fade"><section className="split"><div>
    <div className="kicker">Booking <span className={`tag ${tagFor(b.status)}`}>{b.status === 'PENDING_PAYMENT' ? 'Confirming payment' : b.status}</span></div><h1 style={{ fontSize: '2.8rem' }} className="mono" data-testid="booking-ref">{b.ref}</h1>
    <p>{b.start_date} to {b.end_date}. {b.guests} guests. Arriving by {b.arrival.mode.toLowerCase()} at {b.arrival.place}, {b.arrival.date} {b.arrival.time}.</p>
    <h3>Your people</h3><div className="list">
      <div className="row"><span>Driver</span><span>{b.transport ? `${b.transport.driver}, ${b.transport.driver_phone}, ${b.transport.vehicle}` : 'Being assigned by the operator'}</span></div>
      {b.crew.map((c, i) => <div className="row" key={i} data-testid="crew-row"><span>{c.kind === 'GUIDE' ? 'Guide' : 'Security'}</span><span>{c.name ? <><Link to={`/guides/${c.id}`}>{c.name}</Link> <a href={`https://wa.me/${c.phone.replace(/\D/g, '')}`}>WhatsApp</a></> : `Assigning your ${c.kind === 'GUIDE' ? 'guide' : 'security'}`}</span></div>)}</div>
    <h3 style={{ marginTop: 28 }}>Itinerary <ListenButton text={`Your trip ${b.ref}, from ${b.start_date} to ${b.end_date}, for ${b.guests} guests. ${b.quote.lines.map((l) => `${l.name}, ${l.label}`).join('. ')}.`} testid="itinerary-listen-btn" /></h3>
    {b.quote.lines.map((l) => <div className="row" key={l.listing_id}>
      <div className="item-meta">
        {l.image && <img className="thumb-sm" src={src(l.image)} alt={l.name} loading="lazy" />}
        <div><b>{l.name}</b><br /><span className="muted">{l.label}{l.address ? ` — ${l.address}` : ''}</span>
          {l.directions_url && <div><a className="dir-link" href={l.directions_url} target="_blank" rel="noreferrer">Directions in Google Maps</a></div>}</div>
      </div>
    </div>)}
    <h3 style={{ marginTop: 28 }}>Timeline</h3><div className="tl">{b.timeline.map((t, i) => <div key={i}><span className="mono muted">{fmt(t.at)}</span><br />{t.text}</div>)}</div>
    {b.status === 'COMPLETED' && !b.reviewed && <div className="card" style={{ marginTop: 28 }} data-testid="review-form"><h3>Review your trip</h3>
      {targets.map(([id, n]) => <label key={id}>{n}<select value={rv.ratings[id] || ''} onChange={(e) => setRv({ ...rv, ratings: { ...rv.ratings, [id]: e.target.value } })} data-testid={`review-rating-${id}`}><option value="">Skip</option>{[5, 4, 3, 2, 1].map((x) => <option key={x}>{x}</option>)}</select></label>)}
      <Field label="About the whole experience" type="textarea" value={rv.text} onChange={(e) => setRv({ ...rv, text: e.target.value })} testid="review-text" />
      <Field label="App feedback" type="textarea" value={rv.app_feedback} onChange={(e) => setRv({ ...rv, app_feedback: e.target.value })} testid="review-app-feedback" />
      <label className="check"><input type="checkbox" checked={rv.show_name} onChange={(e) => setRv({ ...rv, show_name: e.target.checked })} /> Show my first name and surname initial</label>
      <button className="btn" onClick={review} data-testid="review-submit-btn">Submit</button></div>}
    {(b.status === 'PAID' || b.status === 'COMPLETED') && <OperatorFeedbackCard />}
    {msg && <div className="okmsg">{msg}</div>}
  </div>
  <aside className="summary"><div className="kicker">{priceLabel}</div><p className="price">{R(b.quote.total_cents)}</p>
    {b.status !== 'PENDING_PAYMENT' && <>
      <p><a className="btn small" style={{ width: '100%', textAlign: 'center' }} href={fileUrl(`/bookings/${ref}/receipt.pdf`)} data-testid="receipt-download-btn">Download Receipt (PDF)</a></p>
      <p><a className="btn ghost small" style={{ width: '100%', textAlign: 'center' }} href={fileUrl(`/bookings/${ref}/itinerary.pdf`)} data-testid="itinerary-download-btn">Download Full Itinerary &amp; Stop Guide (PDF)</a></p>
    </>}
    {b.sos_active && <p><Link className="btn danger" style={{ width: '100%', textAlign: 'center' }} to="/sos" data-testid="booking-sos-btn">SOS &amp; Distress</Link></p>}
    {cp && b.status === 'PAID' && (cp.open ? <div className="card" data-testid="cancel-box"><b>Cancel within 48 hours</b><p>Window closes {fmt(cp.window_closes)}. Your refund would be <b className="mono">{R(cp.refund_cents)}</b>.</p><button className="btn danger small" onClick={cancel} data-testid="cancel-booking-btn">Cancel booking</button></div>
      : <p className="muted">The 48 hour cancellation window has closed.</p>)}
    {b.refund_cents != null && <p className="okmsg">Refunded {R(b.refund_cents)}</p>}
    <p className="muted">Emergency: Police {b.emergency.police}, Ambulance {b.emergency.ambulance}</p></aside></section></div>;
}

export function Sos() {
  const [bs] = useData('/bookings'); const [count, setCount] = useState(null); const [sent, setSent] = useState(null);
  const [distressSent, setDistressSent] = useState(null); const [distressNote, setDistressNote] = useState('');
  const [distressBusy, setDistressBusy] = useState(false); const [err, setErr] = useState(''); const [selectedRef, setSelectedRef] = useState(''); const timer = useRef();
  const confirmed = (bs || []).filter((b) => b.status === 'PAID' || b.status === 'COMPLETED');
  const today = new Date().toISOString().slice(0, 10);
  const defaultBooking = confirmed.find((b) => b.status === 'PAID' && b.start_date <= today && today <= b.end_date)
    || confirmed.find((b) => b.status === 'PAID')
    || confirmed[0];
  const targetBooking = confirmed.find((b) => b.ref === selectedRef) || defaultBooking;
  useEffect(() => { if (!selectedRef && defaultBooking?.ref) setSelectedRef(defaultBooking.ref); }, [defaultBooking?.ref, selectedRef]);
  useEffect(() => { if (count === null) return; if (count === 0) { fire(); return; } timer.current = setTimeout(() => setCount(count - 1), 1000); return () => clearTimeout(timer.current); }, [count]);
  const fire = () => {
    if (!targetBooking) return setErr('You need a confirmed booking to send SOS.');
    setCount(null); setErr('');
    const go = (pos) => api('/sos', { method: 'POST', body: { booking_ref: targetBooking.ref, lat: pos?.coords.latitude ?? null, lng: pos?.coords.longitude ?? null } }).then(setSent).catch((e) => setErr(e.message));
    navigator.geolocation ? navigator.geolocation.getCurrentPosition(go, () => go(null), { timeout: 5000 }) : go(null);
  };
  const sendDistress = () => {
    if (!targetBooking) return setErr('You need a confirmed booking to alert your guide and security.');
    setErr(''); setDistressBusy(true);
    const go = (pos) => api('/sos/distress', {
      method: 'POST',
      body: { booking_ref: targetBooking.ref, lat: pos?.coords.latitude ?? null, lng: pos?.coords.longitude ?? null, note: distressNote },
    }).then((res) => { setDistressSent(res); setDistressNote(''); }).catch((e) => setErr(e.message)).finally(() => setDistressBusy(false));
    navigator.geolocation ? navigator.geolocation.getCurrentPosition(go, () => go(null), { timeout: 5000 }) : go(null);
  };
  const [status, reload] = useData(sent ? `/sos/${sent.id}` : null, [sent?.id]);
  useEffect(() => { if (!sent) return; const t = setInterval(reload, 4000); return () => clearInterval(t); }, [sent]);
  return <div className="wrap fade"><section style={{ maxWidth: 580 }}><h1 style={{ fontSize: '3rem' }}>SOS &amp; Distress</h1>
    {bs && !targetBooking && <p className="muted" data-testid="sos-inactive">You have no confirmed booking yet. Book a trip to alert your guide and security, or call the emergency numbers below.</p>}
    {confirmed.length > 1 && (
      <label style={{ marginBottom: 14 }}>Booking
        <select value={targetBooking?.ref || ''} onChange={(e) => setSelectedRef(e.target.value)} data-testid="sos-booking-select">
          {confirmed.map((b) => <option key={b.ref} value={b.ref}>{b.ref} — {b.start_date} to {b.end_date} ({b.status})</option>)}
        </select>
      </label>
    )}
    {targetBooking && !sent && count === null && <button type="button" className="sos-btn" onClick={() => setCount(5)} data-testid="sos-send-btn">Send SOS to my guide and security</button>}
    {count !== null && <div><p className="price">Sending in {count}</p><button type="button" className="btn" style={{ width: '100%', padding: 26, fontSize: '1.3rem' }} onClick={() => { clearTimeout(timer.current); setCount(null); }} data-testid="sos-cancel-btn">Cancel</button></div>}
    {sent && <div className="okmsg" data-testid="sos-sent">Alert sent at {new Date(sent.at).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}. {status?.responder ? `${status.responder} is responding.` : 'Waiting for your crew to respond.'}</div>}

    <div className="card tint" style={{ marginTop: 26 }}>
      <h3 style={{ marginBottom: 6 }}>Distress Message (WhatsApp &amp; Email)</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: '.9rem' }}>Send an instant distress message to your assigned guide and security officer via WhatsApp and email. Every distress alert is logged for safety monitoring.</p>
      <Field label="Optional message (what do you need?)" type="textarea" value={distressNote} onChange={(e) => setDistressNote(e.target.value)} placeholder="e.g. Delayed at pickup point, please call me" testid="distress-note" />
      <button type="button" className="distress-btn" disabled={!targetBooking || distressBusy} onClick={sendDistress} data-testid="distress-send-btn">
        {distressBusy ? 'Sending distress alert...' : 'Send Distress Message to Guide & Security'}
      </button>
      {distressSent && <div className="okmsg" data-testid="distress-sent">Distress message recorded and sent via WhatsApp &amp; email{distressSent.sent_to?.length ? ` to ${distressSent.sent_to.join(', ')}` : ' (crew assignment pending; support team notified)'}.</div>}
    </div>

    {err && <div className="err">{err}</div>}<EmergencyCalls /></section></div>;
}

function EmergencyCalls() {
  return <div className="list" style={{ marginTop: 28 }}>{[['Police', '10111'], ['Ambulance', '10177'], ['Bak2Roots support', '+27390000100']].map(([n, t]) => <div className="row" key={n}><b>{n}</b><a className="btn small" href={`tel:${t}`} data-testid={`call-${n.split(' ')[0].toLowerCase()}`}>Call {t}</a></div>)}</div>;
}

export function Offline() {
  return <div className="wrap fade"><section style={{ maxWidth: 560 }}><h1 style={{ fontSize: '2.6rem' }}>Emergency numbers</h1><p className="muted">This page works without signal. Your last opened itinerary is kept on this device.</p><EmergencyCalls /></section></div>;
}
