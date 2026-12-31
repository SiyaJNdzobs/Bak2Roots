import React, { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { api, R, CATS, catName, unitName, fileUrl, src } from '../api';
import { ListenButton } from './Auth.jsx';

export const DRONE_IMG = 'https://images.unsplash.com/photo-1610323410467-56256ed97112?w=1800&q=80';
export const useData = (path, deps = []) => {
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  const load = () => path && api(path).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, deps);
  return [d, load, err];
};

export function VideoSlot({ testid = 'tour-video-slot' }) {
  const [m] = useData('/media/tour');
  return (
    <div className="video-slot" data-testid={testid}>
      {m?.kind === 'video' ? <video src={fileUrl(m.url.replace('/api', ''))} autoPlay muted loop playsInline controls /> :
        <div className="drone" style={{ backgroundImage: `url(${DRONE_IMG})` }} />}
      <div className="cap">{m?.kind === 'video' ? m.caption : 'Port Shepstone & South Coast — community showcase.'}</div>
    </div>
  );
}

export const addToPlan = (listing) => {
  const p = JSON.parse(localStorage.getItem('b2r_plan') || '{"guests":2,"days":3,"items":[],"pairs":1}');
  if (!p.items.find((i) => i.listing_id === listing.id)) {
    if (listing.category === 'TRANSPORT' || listing.category === 'ACCOMMODATION') p.items = p.items.filter((i) => i.category !== listing.category);
    p.items.push({ listing_id: listing.id, qty: 1, category: listing.category });
  }
  localStorage.setItem('b2r_plan', JSON.stringify(p));
};

function ReviewList({ items }) {
  if (!items?.length) return <p className="muted">No reviews yet. Reviews appear after completed trips.</p>;
  return <div className="list">{items.map((r) => (
    <div className="row" key={r.id} data-testid="review-item"><div><b>{r.target_name}</b> <span className="mono">{'*'.repeat(r.rating)}</span><br />{r.text}</div><span className="muted">{r.reviewer_name}</span></div>))}</div>;
}

function InstallAppButton() {
  const [promptEvt, setPromptEvt] = useState(null);
  const [installed, setInstalled] = useState(() =>
    typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true)
  );
  const [showIosTip, setShowIosTip] = useState(false);

  useEffect(() => {
    const onBefore = (e) => { e.preventDefault(); setPromptEvt(e); };
    const onInstalled = () => { setInstalled(true); setPromptEvt(null); setShowIosTip(false); };
    window.addEventListener('beforeinstallprompt', onBefore);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBefore);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;

  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  const onClick = async () => {
    if (promptEvt) {
      promptEvt.prompt();
      const res = await promptEvt.userChoice.catch(() => null);
      if (res?.outcome === 'accepted') setInstalled(true);
      setPromptEvt(null);
    } else if (isIos) {
      setShowIosTip((v) => !v);
    } else {
      setShowIosTip((v) => !v);
    }
  };

  return (
    <div style={{ marginTop: 14 }}>
      <button type="button" className="btn install" onClick={onClick} data-testid="install-app-btn">
        Add Bak2Roots App to Device
      </button>
      {showIosTip && (
        <div className="install-tip" data-testid="install-app-tip">
          {isIos
            ? <>On iPhone / iPad: tap the <b>Share</b> button at the bottom of Safari, then tap <b>Add to Home Screen</b>.</>
            : <>Open your browser menu (<b>⋮</b> or <b>⋯</b>) and tap <b>Install app</b> or <b>Add to Home screen</b> to add Bak2Roots as a one-tap app icon.</>}
        </div>
      )}
    </div>
  );
}

export function Home() {
  const [pk] = useData('/packages');
  const [rv] = useData('/reviews?limit=6');
  return (
    <div className="wrap fade">
      <div className="hero">
        <div>
          <div className="kicker">Port Shepstone, South Coast</div>
          <h1>A whole community, booked as one trip.</h1>
          <p className="lead">Stay with local hosts, eat at their tables, walk with their guides. One booking, one payment, one dedicated driver, and a verified guide and security officer with you throughout.</p>
          <div className="hero-actions">
            <Link className="btn" to="/plan" data-testid="start-planning-btn">Start planning</Link>
            <Link className="btn ghost" to="/catalog" data-testid="browse-catalog-btn">Browse the catalog</Link>
          </div>
          <InstallAppButton />
        </div>
        <VideoSlot />
      </div>
      <div className="steps">
        {[['Choose', 'Pick guests and days, then tap to add a stay, transport, activities and meals.'], ['Pay once', 'One secure payment covers every operator, your driver and your crew.'], ['Travel', 'Your guide and security meet you at check-in and stay with you until you leave.']].map(([t, d], i) => (
          <div key={t}><div className="num">0{i + 1}</div><h3>{t}</h3><p className="muted">{d}</p></div>))}
      </div>
      <section>
        <div className="kicker">Featured packages</div><h2>Start from a ready trip, then make it yours</h2>
        {pk?.map((p) => (
          <div className="pkg" key={p.slug} data-testid={`package-card-${p.slug}`}>
            <img src={src(p.image)} alt={p.title} />
            <div className="body">
              <span className="tag">{p.guests} guests</span> <span className="tag">{p.days} days</span>
              <h3 style={{ marginTop: 14, fontSize: '1.7rem' }}>{p.title}</h3>
              <p>{p.summary}</p>
              <p className="price">{R(p.quote.total_cents)} <span className="muted" style={{ fontSize: '1rem' }}>all in, including crew and fees</span></p>
              <Link className="btn" to={`/packages/${p.slug}`} data-testid={`package-open-${p.slug}`}>See the details</Link>
            </div>
          </div>))}
      </section>
      <section><div className="kicker">Public reviews</div><h2>What travellers said</h2><ReviewList items={rv} /></section>
    </div>
  );
}

export function PackagePage() {
  const { slug } = useParams(); const nav = useNavigate();
  const [p] = useData(`/packages/${slug}`, [slug]);
  if (!p) return <div className="wrap"><p>Loading</p></div>;
  const customise = () => {
    localStorage.setItem('b2r_plan', JSON.stringify({ guests: p.guests, days: p.days, pairs: 1, items: p.items.map((i, k) => ({ ...i, category: p.quote.lines[k].category })) }));
    nav('/plan');
  };
  const q = p.quote;
  return (
    <div className="wrap fade"><section className="split">
      <div>
        <div className="kicker">{p.guests} guests, {p.days} days, {q.nights} nights</div><h1 style={{ fontSize: '3rem' }}>{p.title}</h1><p className="lead">{p.summary}</p>
        <p><ListenButton text={`${p.title}. ${p.summary} Included: ${q.lines.map((l) => l.name).join(', ')}.`} testid="package-listen-btn" /></p>
        <VideoSlot testid="package-video" />
        <h3 style={{ marginTop: 32 }}>What is included</h3>
        <div className="list">{q.lines.map((l) => <div className="row" key={l.listing_id}><div><b>{l.name}</b><br /><span className="muted">{catName(l.category)}, {l.label}</span></div><span className="mono">{R(l.amount_cents)}</span></div>)}
          <div className="row"><div><b>Verified guide and security pair</b><br /><span className="muted">With you for the whole trip</span></div><span className="mono">{R(q.crew_listed_cents)}</span></div></div>
      </div>
      <aside className="summary"><div className="kicker">Price</div><div className="row"><span>Package</span><span className="mono">{R(q.base_cents)}</span></div>
        <div className="row"><span>Service fee 11%</span><span className="mono">{R(q.tourist_fee_cents)}</span></div>
        <p className="price" data-testid="package-total">{R(q.total_cents)}</p>
        <button className="btn" onClick={customise} data-testid="customise-package-btn">Customise this package</button></aside>
    </section></div>
  );
}

export function Catalog() {
  const [cat, setCat] = useState('ACCOMMODATION'); const [max, setMax] = useState('');
  const [items] = useData(`/catalog?category=${cat}`, [cat]); const [added, setAdded] = useState('');
  const shown = (items || []).filter((l) => !max || l.price_cents <= max * 100);
  return (
    <div className="wrap fade"><section>
      <div className="kicker">Full catalog</div><h1 style={{ fontSize: '3rem' }}>Everything in the community</h1>
      <div className="tabs">{CATS.map((c) => <button key={c} className={c === cat ? 'on' : ''} onClick={() => setCat(c)} data-testid={`cat-tab-${c.toLowerCase()}`}>{catName(c)}</button>)}</div>
      <label style={{ maxWidth: 260 }}>Maximum price in rand<input type="number" value={max} onChange={(e) => setMax(e.target.value)} data-testid="catalog-max-price" /></label>
      {added && <div className="okmsg">{added} added to your plan. <Link to="/plan">Open your plan</Link></div>}
      <div className="list" style={{ marginTop: 20 }}>{shown.map((l) => (
        <div className="row" key={l.id} data-testid="catalog-item">
          <div className="item-meta" style={{ maxWidth: 680 }}>
            <img className="thumb" src={src(l.image) || DRONE_IMG} alt={l.name} loading="lazy" />
            <div>
              <Link to={`/operators/${l.operator_id}`}><b>{l.name}</b></Link><br />
              <span className="muted">{l.address}. {l.description}{l.seats_max ? ` Seats ${l.seats_min} to ${l.seats_max}.` : ''}</span>
              {l.directions_url && <div><a className="dir-link" href={l.directions_url} target="_blank" rel="noreferrer" data-testid={`dir-link-${l.id}`}>Open directions in Google Maps</a></div>}
            </div>
          </div>
          <div className="row-end"><div className="mono">{R(l.price_cents)} {unitName(l.unit)}</div><button className="btn small" onClick={() => { addToPlan(l); setAdded(l.name); }} data-testid={`add-to-plan-${l.id}`}>Add to package</button></div>
        </div>))}</div>
    </section></div>
  );
}

export function Tour() {
  return <div className="wrap fade"><section><div className="kicker">Virtual community tour</div><h1 style={{ fontSize: '3rem' }}>See Port Shepstone before you go</h1>
    <VideoSlot testid="tour-page-video" /><p style={{ marginTop: 12 }}><ListenButton text="Welcome to Port Shepstone on South Africa's South Coast. From the uMzimkhulu River mouth to scenic beaches, river gorges, local kitchens and community cultural experiences, this is a whole community you can book as one trip." testid="tour-listen-btn" /></p><p className="muted" style={{ marginTop: 16 }}>Highlights: uMzimkhulu River mouth, South Coast beaches, heritage routes, local kitchens and community-led experiences.</p>
    <Link className="btn" to="/plan">Start planning</Link></section></div>;
}

export function Reviews() {
  const [rv] = useData('/reviews?limit=200');
  return <div className="wrap fade"><section><h1 style={{ fontSize: '3rem' }}>All public reviews</h1><ReviewList items={rv} /><p><Link className="btn" to="/plan">Start planning</Link></p></section></div>;
}

export function OperatorPage() {
  const { id } = useParams(); const [o] = useData(`/operators/${id}`, [id]); const [added, setAdded] = useState(false);
  if (!o) return <div className="wrap"><p>Loading</p></div>;
  return <div className="wrap fade"><section><div className="kicker">{catName(o.category)}</div>
    <div className="item-meta" style={{ marginBottom: 16 }}>
      {o.image && <img className="thumb" style={{ width: 112, height: 112 }} src={src(o.image)} alt={o.name} />}
      <div><h1 style={{ fontSize: '2.6rem', marginBottom: 4 }}>{o.name}</h1>{o.directions_url && <a className="dir-link" href={o.directions_url} target="_blank" rel="noreferrer">Open directions in Google Maps</a>}</div>
    </div>
    <p>{o.description}</p><p className="muted">{o.address}. Accessibility: {o.accessibility || 'Ask the operator'}.</p>
    {o.listings.map((l) => <div className="row" key={l.id}><span>{l.name} <span className="mono">{R(l.price_cents)} {unitName(l.unit)}</span></span><button className="btn small" onClick={() => { addToPlan(l); setAdded(true); }} data-testid="operator-add-btn">Add to package</button></div>)}
    {added && <div className="okmsg">Added. <Link to="/plan">Open your plan</Link></div>}
    <h3 style={{ marginTop: 30 }}>Reviews</h3><ReviewList items={o.reviews} /></section></div>;
}

export function GuidePage() {
  const { id } = useParams(); const [g] = useData(`/guides/${id}`, [id]);
  if (!g) return <div className="wrap"><p>Loading</p></div>;
  return <div className="wrap fade"><section><div className="kicker">{g.role === 'GUIDE' ? 'Tour guide' : 'Security'} {g.verified && <span className="tag ok">Verified</span>}</div>
    <h1 style={{ fontSize: '3rem' }}>{g.name}</h1><p>{g.bio}</p><p className="muted">Languages: {g.languages.join(', ') || 'English'}</p><ReviewList items={g.reviews} />
    <button className="btn ghost" onClick={() => window.history.back()}>Back to booking</button></section></div>;
}

export function Terms({ popia }) {
  const { role = 'tourist' } = useParams(); const [t] = useData(`/terms/${role}`, [role]);
  return <div className="wrap fade"><section style={{ maxWidth: 760 }}><div className="kicker">{popia ? 'POPIA notice' : `Terms for ${role}`}{t && `, version ${t.version}`}</div>
    <h1 style={{ fontSize: '2.6rem' }}>{popia ? 'How we look after your information' : 'Terms and conditions'}</h1>
    <p>{t?.body}</p>
    {popia && <p>We protect passwords using modern cryptographic hashing and encrypt personal phone numbers at rest. Verification documents are stored privately so only you and authorised reviewers can open them, and every review is logged. Safety location data is deleted after 30 days. Transaction records are retained for accountability, and you can request anonymisation at any time from your profile.</p>}</section></div>;
}
