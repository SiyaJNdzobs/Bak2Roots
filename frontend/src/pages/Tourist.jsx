import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, R, CATS, catName, unitName, fileUrl, fmt } from '../api';
import { useAuth } from '../App.jsx';
import { useData } from './Public.jsx';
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
  const minDate = new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10);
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
            <div style={{ maxWidth: 520 }}><b>{l.name}</b><br /><span className="muted">{l.address}{l.seats_max ? `. Seats ${l.seats_min} to ${l.seats_max}` : ''}{small ? '. Too few seats for your group' : ''}</span></div>
            <div style={{ textAlign: 'right' }}><div className="mono">{R(l.price_cents)} {unitName(l.unit)}</div>
              <button className={`btn small ${has(l.id) ? '' : 'ghost'}`} disabled={small} onClick={() => toggle(l)} data-testid={`plan-toggle-${l.id}`}>{has(l.id) ? 'Remove' : 'Add'}</button></div></div>; })}</div>
        {q && <><h3 style={{ marginTop: 36 }}>Day by day</h3><div className="tl" data-testid="plan-days-view">{Array.from({ length: +p.days }, (_, d) => <div key={d}><b>Day {d + 1}</b>{' '}
          <span className="muted">{d === 0 ? 'Pickup and check-in, meet your guide and security. ' : ''}{q.lines.filter((l) => !['TRANSPORT', 'ACCOMMODATION'].includes(l.category)).filter((_, k) => k % +p.days === d).map((l) => l.name).join(', ') || 'Free time with your crew.'}{d === +p.days - 1 ? ' Check-out and return trip.' : ''}</span></div>)}</div></>}
      </div>
      <aside className="summary" data-testid="plan-summary"><div className="kicker">Your package</div>
        {!q && <p className="muted">Add a stay, transport and a few experiences.</p>}
        {q && <>{q.lines.map((l) => <div className="row" key={l.listing_id}><span style={{ maxWidth: 210 }}>{l.name}<br /><span className="muted" style={{ fontSize: '.85rem' }}>{l.label}</span>
          {['ADVENTURE', 'CULTURAL', 'DINING', 'NIGHTLIFE', 'ENTERTAINMENT'].includes(l.category) && <span> <button className="btn small ghost" onClick={() => setQty(l.listing_id, l.qty - 1)}>less</button> <button className="btn small ghost" onClick={() => setQty(l.listing_id, l.qty + 1)}>more</button></span>}</span><span className="mono">{R(l.amount_cents)}</span></div>)}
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
  const [a, setA] = useState({ mode: 'AIR', date: p.start_date, time: '10:00', place: 'Cape Town International Airport', eta_accommodation: '' });
  const [names, setNames] = useState(Array.from({ length: +p.guests }, (_, i) => (i === 0 ? `${user.first_name} ${user.last_name}` : '')));
  const [q, setQ] = useState(null);
  const confirm = async () => { setErr(''); try {
    const body = { guests: +p.guests, days: +p.days, start_date: p.start_date, pairs: +p.pairs, items: p.items.map(({ listing_id, qty }) => ({ listing_id, qty })), arrival: a, guest_names: names };
    const { ref } = await api('/bookings', { method: 'POST', body }); const pay = await api(`/payments/initialize/${ref}`, { method: 'POST', body: { callback_url: `${window.location.origin}/payment/callback` } });
    if (pay.simulated) nav(pay.authorization_url); else window.location.href = pay.authorization_url;
  } catch (x) { setErr(x.message); } };
  useEffect(() => { if (step === 3) api('/quote', { method: 'POST', body: { guests: +p.guests, days: +p.days, start_date: p.start_date, items: p.items.map(({ listing_id, qty }) => ({ listing_id, qty })), pairs: +p.pairs } }).then(setQ); }, [step]);
  return <div className="wrap fade"><section style={{ maxWidth: 680 }}><div className="kicker">Step {step} of 3</div>
    {step === 1 && <><h1 style={{ fontSize: '2.6rem' }}>How are you arriving?</h1><p className="muted">Book your own flight first. We never ask for a flight number.</p>
      <div className="tabs">{['AIR', 'ROAD'].map((m) => <button key={m} className={a.mode === m ? 'on' : ''} onClick={() => setA({ ...a, mode: m, place: m === 'AIR' ? 'Cape Town International Airport' : '' })} data-testid={`arrival-${m.toLowerCase()}`}>{m === 'AIR' ? 'By air' : 'By road'}</button>)}</div>
      <div className="grid2"><Field label="Date" type="date" value={a.date} onChange={(e) => setA({ ...a, date: e.target.value })} testid="arrival-date" /><Field label="Time" type="time" value={a.time} onChange={(e) => setA({ ...a, time: e.target.value })} testid="arrival-time" /></div>
      <Field label={a.mode === 'AIR' ? 'Airport' : 'Pickup point'} value={a.place} onChange={(e) => setA({ ...a, place: e.target.value })} placeholder="Where the driver meets you" testid="arrival-place" />
      {a.mode === 'ROAD' && <Field label="Estimated arrival at accommodation" type="time" value={a.eta_accommodation} onChange={(e) => setA({ ...a, eta_accommodation: e.target.value })} testid="arrival-eta" />}
      <p><button className="btn" onClick={() => setStep(2)} data-testid="checkout-next-1">Continue</button></p></>}
    {step === 2 && <><h1 style={{ fontSize: '2.6rem' }}>Who is travelling?</h1><p className="muted">First name and surname of every guest, as on their ID. No ID numbers are stored.</p>
      {names.map((n, i) => <Field key={i} label={`Guest ${i + 1}`} value={n} onChange={(e) => setNames(names.map((x, k) => (k === i ? e.target.value : x)))} placeholder="First name and surname" testid={`guest-name-${i}`} />)}
      <p><button className="btn ghost" onClick={() => setStep(1)}>Back</button> <button className="btn" onClick={() => setStep(3)} data-testid="checkout-next-2">Continue</button></p></>}
    {step === 3 && q && <><h1 style={{ fontSize: '2.6rem' }}>Confirm and pay</h1>
      {q.lines.map((l) => <div className="row" key={l.listing_id}><span>{l.name}</span><span className="mono">{R(l.amount_cents)}</span></div>)}
      <div className="row"><span>Guide and security</span><span className="mono">{R(q.crew_listed_cents)}</span></div><div className="row"><span>Service fee 11%</span><span className="mono">{R(q.tourist_fee_cents)}</span></div>
      <p className="price" data-testid="checkout-total">{R(q.total_cents)}</p>
      <div className="card tint">You can cancel only within 48 hours of paying. After that the booking cannot be cancelled. Your stay is held for 15 minutes while you pay.</div>
      {err && <div className="err" data-testid="checkout-error">{err}</div>}
      <p><button className="btn ghost" onClick={() => setStep(2)}>Back</button> <button className="btn" onClick={confirm} data-testid="pay-with-paystack-btn">Pay with Paystack</button></p></>}
  </section></div>;
}

export function PaymentCallback() {
  const nav = useNavigate(); const [err, setErr] = useState(''); const done = useRef(false);
  useEffect(() => { if (done.current) return; done.current = true;
    const p = new URLSearchParams(window.location.search); const ref = p.get('reference') || p.get('trxref');
    api(`/payments/verify/${ref}`).then((d) => nav(`/bookings/${d.ref}`, { replace: true })).catch((x) => setErr(x.message)); }, []);
  return <div className="wrap"><section><h2>Confirming your payment with Paystack</h2>{err && <div className="err">{err}</div>}</section></div>;
}

export function PaySim() {
  const { ref } = useParams(); const [b] = useData(`/bookings/${ref}`, [ref]); const nav = useNavigate(); const [state, setState] = useState(''); const [err, setErr] = useState('');
  const pay = async () => { setState('Confirming payment'); try { await api(`/payments/sim/${ref}/pay`, { method: 'POST' }); setTimeout(() => nav(`/bookings/${ref}`), 900); } catch (x) { setErr(x.message); setState(''); } };
  if (!b) return <div className="wrap"><p>Loading</p></div>;
  return <div className="wrap fade"><section style={{ maxWidth: 520 }}><div className="kicker">Paystack test checkout (simulated)</div>
    <div className="card"><p className="mono">{b.ref}</p><p className="price">{R(b.quote.total_cents)}</p><p className="muted">Test mode. No real card is charged. Payment is confirmed only by a signed webhook, exactly like live Paystack.</p>
      {err && <div className="err">{err}</div>}<button className="btn" onClick={pay} disabled={!!state} data-testid="sim-pay-btn">{state || 'Pay now with test card'}</button></div></section></div>;
}

const tagFor = (s) => ({ PAID: 'ok', COMPLETED: 'ok', PENDING_PAYMENT: 'warn', CANCELLED: 'bad', EXPIRED: 'bad' }[s]);

export function Bookings() {
  const [bs] = useData('/bookings'); const [drafts] = useData('/drafts');
  return <div className="wrap fade"><section><h1 style={{ fontSize: '3rem' }}>My trips</h1>
    <div className="list">{bs?.map((b) => <div className="row" key={b.ref} data-testid="booking-row"><span><Link to={`/bookings/${b.ref}`}><b className="mono">{b.ref}</b></Link> {b.start_date} to {b.end_date}, {b.guests} guests</span><span className={`tag ${tagFor(b.status)}`}>{b.status.replace('_', ' ')}</span></div>)}
      {bs && !bs.length && <p className="muted">No trips yet. <Link to="/plan">Plan one</Link></p>}</div>
    {drafts?.length > 0 && <><h3 style={{ marginTop: 32 }}>Saved drafts</h3>{drafts.map((d) => <div className="row" key={d.id}><span>{d.name}, {d.guests} guests, {d.days} days</span>
      <Link className="btn small ghost" to="/plan" onClick={() => localStorage.setItem('b2r_plan', JSON.stringify(d))}>Open draft</Link></div>)}</>}</section></div>;
}

export function BookingDetail() {
  const { ref } = useParams(); const [b, load] = useData(`/bookings/${ref}`, [ref]); const [cp, setCp] = useState(null); const [msg, setMsg] = useState('');
  const [rv, setRv] = useState({ ratings: {}, text: '', show_name: true, app_feedback: '' });
  useEffect(() => { if (b?.status === 'PENDING_PAYMENT') { const t = setInterval(load, 3000); return () => clearInterval(t); } if (b?.status === 'PAID') api(`/bookings/${ref}/cancel-preview`).then(setCp).catch(() => {}); }, [b?.status]);
  if (!b) return <div className="wrap"><p>Loading</p></div>;
  const cancel = async () => { if (!window.confirm(`Cancel and receive ${R(cp.refund_cents)}?`)) return; await api(`/bookings/${ref}/cancel`, { method: 'POST' }); load(); };
  const review = async () => { try { await api(`/bookings/${ref}/review`, { method: 'POST', body: rv }); setMsg('Thank you. Your review is public.'); load(); } catch (x) { setMsg(x.message); } };
  const targets = [...b.quote.lines.map((l) => [l.operator_id, l.operator_name]), ...b.crew.filter((c) => c.id).map((c) => [c.id, c.name]), ['EXPERIENCE', 'Whole experience']];
  return <div className="wrap fade"><section className="split"><div>
    <div className="kicker">Booking <span className={`tag ${tagFor(b.status)}`}>{b.status === 'PENDING_PAYMENT' ? 'Confirming payment' : b.status}</span></div><h1 style={{ fontSize: '2.8rem' }} className="mono" data-testid="booking-ref">{b.ref}</h1>
    <p>{b.start_date} to {b.end_date}. {b.guests} guests. Arriving by {b.arrival.mode.toLowerCase()} at {b.arrival.place}, {b.arrival.date} {b.arrival.time}.</p>
    <h3>Your people</h3><div className="list">
      <div className="row"><span>Driver</span><span>{b.transport ? `${b.transport.driver}, ${b.transport.driver_phone}, ${b.transport.vehicle}` : 'Being assigned by the operator'}</span></div>
      {b.crew.map((c, i) => <div className="row" key={i} data-testid="crew-row"><span>{c.kind === 'GUIDE' ? 'Guide' : 'Security'}</span><span>{c.name ? <><Link to={`/guides/${c.id}`}>{c.name}</Link> <a href={`https://wa.me/${c.phone.replace(/\D/g, '')}`}>WhatsApp</a></> : `Assigning your ${c.kind === 'GUIDE' ? 'guide' : 'security'}`}</span></div>)}</div>
    <h3 style={{ marginTop: 28 }}>Itinerary <ListenButton text={`Your trip ${b.ref}, from ${b.start_date} to ${b.end_date}, for ${b.guests} guests. ${b.quote.lines.map((l) => `${l.name}, ${l.label}`).join('. ')}.`} testid="itinerary-listen-btn" /></h3>{b.quote.lines.map((l) => <div className="row" key={l.listing_id}><span>{l.name}</span><span className="muted">{l.label}</span></div>)}
    <h3 style={{ marginTop: 28 }}>Timeline</h3><div className="tl">{b.timeline.map((t, i) => <div key={i}><span className="mono muted">{fmt(t.at)}</span><br />{t.text}</div>)}</div>
    {b.status === 'COMPLETED' && !b.reviewed && <div className="card" style={{ marginTop: 28 }} data-testid="review-form"><h3>Review your trip</h3>
      {targets.map(([id, n]) => <label key={id}>{n}<select value={rv.ratings[id] || ''} onChange={(e) => setRv({ ...rv, ratings: { ...rv.ratings, [id]: e.target.value } })} data-testid={`review-rating-${id}`}><option value="">Skip</option>{[5, 4, 3, 2, 1].map((x) => <option key={x}>{x}</option>)}</select></label>)}
      <Field label="About the whole experience" type="textarea" value={rv.text} onChange={(e) => setRv({ ...rv, text: e.target.value })} testid="review-text" />
      <Field label="Ideas to improve the app (only admins see this)" type="textarea" value={rv.app_feedback} onChange={(e) => setRv({ ...rv, app_feedback: e.target.value })} testid="review-app-feedback" />
      <label className="check"><input type="checkbox" checked={rv.show_name} onChange={(e) => setRv({ ...rv, show_name: e.target.checked })} /> Show my first name and surname initial</label>
      <button className="btn" onClick={review} data-testid="review-submit-btn">Submit</button></div>}
    {msg && <div className="okmsg">{msg}</div>}
  </div>
  <aside className="summary"><div className="kicker">Paid</div><p className="price">{R(b.quote.total_cents)}</p>
    {b.status !== 'PENDING_PAYMENT' && <p><a className="btn ghost small" href={fileUrl(`/bookings/${ref}/receipt.pdf`)} data-testid="receipt-download-btn">Download receipt and itinerary</a></p>}
    {b.sos_active && <p><Link className="btn danger" to="/sos" data-testid="booking-sos-btn">SOS</Link></p>}
    {cp && b.status === 'PAID' && (cp.open ? <div className="card" data-testid="cancel-box"><b>Cancel within 48 hours</b><p>Window closes {fmt(cp.window_closes)}. Your refund would be <b className="mono">{R(cp.refund_cents)}</b>.</p><button className="btn danger small" onClick={cancel} data-testid="cancel-booking-btn">Cancel booking</button></div>
      : <p className="muted">The 48 hour cancellation window has closed.</p>)}
    {b.refund_cents != null && <p className="okmsg">Refunded {R(b.refund_cents)}</p>}
    <p className="muted">Emergency: Police {b.emergency.police}, Ambulance {b.emergency.ambulance}</p></aside></section></div>;
}

export function Sos() {
  const [bs] = useData('/bookings'); const [count, setCount] = useState(null); const [sent, setSent] = useState(null); const [err, setErr] = useState(''); const timer = useRef();
  const active = bs?.find((b) => b.status === 'PAID' && b.start_date <= new Date().toISOString().slice(0, 10) && new Date().toISOString().slice(0, 10) <= b.end_date);
  useEffect(() => { if (count === null) return; if (count === 0) { fire(); return; } timer.current = setTimeout(() => setCount(count - 1), 1000); return () => clearTimeout(timer.current); }, [count]);
  const fire = () => { setCount(null); const go = (pos) => api('/sos', { method: 'POST', body: { booking_ref: active.ref, lat: pos?.coords.latitude ?? null, lng: pos?.coords.longitude ?? null } }).then(setSent).catch((e) => setErr(e.message));
    navigator.geolocation ? navigator.geolocation.getCurrentPosition(go, () => go(null), { timeout: 5000 }) : go(null); };
  const [status, reload] = useData(sent ? `/sos/${sent.id}` : null, [sent?.id]);
  useEffect(() => { if (!sent) return; const t = setInterval(reload, 4000); return () => clearInterval(t); }, [sent]);
  return <div className="wrap fade"><section style={{ maxWidth: 560 }}><h1 style={{ fontSize: '3rem' }}>SOS</h1>
    {!active && <p className="muted" data-testid="sos-inactive">SOS works only between your trip start and end dates. For an emergency now call the numbers below.</p>}
    {active && !sent && count === null && <button className="sos-btn" onClick={() => setCount(5)} data-testid="sos-send-btn">Send SOS to my guide and security</button>}
    {count !== null && <div><p className="price">Sending in {count}</p><button className="btn" style={{ width: '100%', padding: 26, fontSize: '1.3rem' }} onClick={() => { clearTimeout(timer.current); setCount(null); }} data-testid="sos-cancel-btn">Cancel</button></div>}
    {sent && <div className="okmsg" data-testid="sos-sent">Alert sent at {new Date(sent.at).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}. {status?.responder ? `${status.responder} is responding.` : 'Waiting for your crew to respond.'}</div>}
    {err && <div className="err">{err}</div>}<EmergencyCalls /></section></div>;
}

function EmergencyCalls() {
  return <div className="list" style={{ marginTop: 28 }}>{[['Police', '10111'], ['Ambulance', '10177'], ['Bak2Roots support', '+27390000100']].map(([n, t]) => <div className="row" key={n}><b>{n}</b><a className="btn small" href={`tel:${t}`} data-testid={`call-${n.split(' ')[0].toLowerCase()}`}>Call {t}</a></div>)}</div>;
}

export function Offline() {
  return <div className="wrap fade"><section style={{ maxWidth: 560 }}><h1 style={{ fontSize: '2.6rem' }}>Emergency numbers</h1><p className="muted">This page works without signal. Your last opened itinerary is kept on this device.</p><EmergencyCalls /></section></div>;
}
