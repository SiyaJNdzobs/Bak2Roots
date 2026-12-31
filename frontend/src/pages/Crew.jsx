import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, R, fmt, src, fileUrl } from '../api';
import { useAuth } from '../App.jsx';
import { useData } from './Public.jsx';
import { Field } from './Auth.jsx';

export function Earnings({ path = '/earnings', showDownloads = false }) {
  const [e, load] = useData(path);
  return <div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
      {showDownloads && <>
        <a className="btn small" href={fileUrl('/operator/earnings/report.pdf')} data-testid="op-download-pdf">Download Payout Statement (PDF)</a>
        <a className="btn small ghost" href={fileUrl('/operator/earnings/report.csv')} data-testid="op-download-csv">Download Payout Statement (CSV)</a>
      </>}
      <button type="button" className="btn small ghost" onClick={load} data-testid="refresh-earnings-btn">Refresh status</button>
    </div>
    <div className="list" data-testid="earnings-list">
      {e?.map((x, i) => <div className="row" key={i}>
        <div>
          <b className="mono">{x.booking_ref}</b>{x.label ? ` — ${x.label}` : ''}<br />
          <span className="muted" style={{ fontSize: '.86rem' }}>
            {x.status === 'PAID' ? `Paid ${fmt(x.paid_at)}` : x.status === 'SCHEDULED' ? `Releases ${fmt(x.release_at)}` : x.status.toLowerCase()}
            {x.gross_cents != null && ` • Gross ${R(x.gross_cents)} • Fee ${R(x.fee_cents || 0)}`}
            {x.note ? ` • ${x.note}` : ''}
          </span>
        </div>
        <b className="mono">{R(x.amount_cents)}</b>
      </div>)}
      {e && !e.length && <p className="muted">No earnings yet.</p>}
    </div>
  </div>;
}

export function CrewHome() {
  const [sp] = useSearchParams(); const t = sp.get('t') || 'gig'; const { user } = useAuth(); const [msg, setMsg] = useState('');
  const [gig, loadGig] = useData('/crew/my-gig'); const [board, loadBoard] = useData('/crew/gigs'); const [drops, loadDrops] = useData(user.status === 'ACTIVE' ? '/crew/drops' : null);
  const [reps] = useData(user.status === 'ACTIVE' ? '/crew/replacements' : null); const [mine] = useData('/me/reviews'); const [drop, setDrop] = useState({ reason: '', replacement_id: '' });
  const act = async (fn, ok) => { setMsg(''); try { await fn(); setMsg(ok); loadGig(); loadBoard(); loadDrops?.(); } catch (x) { setMsg(x.message); } };
  return <div className="wrap fade"><section>
    <div className="kicker">{user.role === 'GUIDE' ? 'Tour guide' : 'Security'}, {user.status.toLowerCase().replace('_', ' ')}</div><h1 style={{ fontSize: '2.8rem' }}>Hello {user.first_name}</h1>
    <div className="tabs">{[['gig', 'My gig'], ['board', 'Gig board'], ['earnings', 'Earnings'], ['reviews', 'Reviews and warnings']].map(([k, l]) => <Link key={k} to={`/crew?t=${k}`} className={`btn small ${t === k ? '' : 'ghost'}`} style={{ border: 0 }} data-testid={`crew-tab-${k}`}>{l}</Link>)}</div>
    {msg && <div className="okmsg" data-testid="crew-msg">{msg}</div>}
    {drops?.map((d) => <div className="card tint" key={d.id}>A colleague asked you to take over a gig. <button className="btn small" onClick={() => act(() => api(`/crew/drops/${d.id}/confirm`, { method: 'POST' }), 'Gig moved to you.')} data-testid="confirm-drop-btn">Confirm</button></div>)}
    {t === 'gig' && gig === null && !board && <p className="muted">Loading</p>}
    {t === 'gig' && (board || gig) && (gig ? <div className="split" data-testid="my-gig"><div>
      <h2 className="mono">{gig.booking.ref}</h2><p>{gig.booking.start_date} to {gig.booking.end_date}, {gig.booking.guests} guests. Arrival by {gig.booking.arrival.mode.toLowerCase()} at {gig.booking.arrival.place} {gig.booking.arrival.time}.</p>
      {gig.sos.filter((s) => s.status !== 'RESOLVED').map((s) => <div className="err" key={s.id} data-testid="crew-sos-alert"><b>SOS from {s.tourist_name}</b> at {fmt(s.at)}. {s.lat != null && <a href={`https://maps.google.com/?q=${s.lat},${s.lng}`}>Open location</a>}
        <p><a className="btn small" href={`tel:${s.tourist_phone}`}>Call tourist</a> <a className="btn small" href="tel:10111">Police 10111</a> <a className="btn small" href="tel:10177">Ambulance 10177</a> {s.status === 'SENT' && <button className="btn small danger" onClick={() => act(() => api(`/sos/${s.id}/respond`, { method: 'POST' }), 'Tourist told you are responding.')} data-testid="sos-respond-btn">I am responding</button>}</p>
        {s.status === 'RESPONDING' && <button className="btn small ghost" onClick={() => { const n = window.prompt('Incident note'); n && act(() => api(`/sos/${s.id}/note`, { method: 'POST', body: { text: n } }), 'Note saved.'); }}>Log incident note</button>}</div>)}
      <h3>Itinerary &amp; stops</h3>{gig.booking.lines.map((l, i) => <div className="row" key={i}>
        <div className="item-meta">
          {l.image && <img className="thumb-sm" src={src(l.image)} alt={l.name} loading="lazy" />}
          <div><b>{l.name}</b>{l.est_time && <span className="tag" style={{ marginLeft: 8 }}>Day {l.day_number} • {l.est_time}</span>}<br /><span className="muted">{l.label}{l.address ? ` — ${l.address}` : ''}</span>
            {l.directions_url && <div><a className="dir-link" href={l.directions_url} target="_blank" rel="noreferrer">Directions</a></div>}</div>
        </div>
      </div>)}
      <h3 style={{ marginTop: 24 }}>Guests</h3><p>{gig.booking.guest_names.join(', ')}</p>
      <p style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <button className="btn" onClick={() => act(() => api(`/crew/gigs/${gig.gig.id}/arrived`, { method: 'POST' }), 'Marked as arrived.')} data-testid="arrived-btn">I have arrived</button>
        {gig.booking.route_url && <a className="btn ghost" href={gig.booking.route_url} target="_blank" rel="noreferrer" data-testid="open-route-btn">Open full Google Maps route</a>}
        {user.role === 'GUIDE' && <a className="btn ghost" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(gig.booking.tier2_whatsapp_message || `Bak2Roots route ${gig.booking.ref}\n${gig.booking.route_url || ''}`)}`} data-testid="share-route-btn">Share route on Tier 2 WhatsApp</a>}
        {user.role === 'GUIDE' && gig.booking.tier2_group_url && <a className="btn ghost small" href={gig.booking.tier2_group_url} target="_blank" rel="noreferrer" data-testid="open-tier2-group-btn">Open Tier 2 Group</a>}
        <a className="btn ghost small" href={fileUrl(`/bookings/${gig.booking.ref}/itinerary.pdf`)}>Download itinerary PDF</a>
      </p>
      <div className="card"><h3>Drop this gig</h3><p className="muted">At least 24 hours before arrival. Your replacement has 6 hours to confirm.</p>
        <label>Replacement<select value={drop.replacement_id} onChange={(e) => setDrop({ ...drop, replacement_id: e.target.value })} data-testid="drop-replacement-select"><option value="">Choose</option>{reps?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
        <Field label="Reason for dropping" value={drop.reason} onChange={(e) => setDrop({ ...drop, reason: e.target.value })} testid="drop-reason" />
        <button className="btn small ghost" onClick={() => act(() => api(`/crew/gigs/${gig.gig.id}/drop`, { method: 'POST', body: drop }), 'Drop requested.')} data-testid="drop-request-btn">Request drop</button></div></div>
      <aside className="summary"><div className="kicker">Contacts</div><div className="row"><span>Tourist {gig.tourist.name}</span><a href={`https://wa.me/${gig.tourist.phone.replace(/\D/g, '')}`} data-testid="contact-tourist-btn">WhatsApp</a></div>
        {gig.partners.map((p, i) => <div className="row" key={i}><span>{p.kind.toLowerCase()} {p.name}</span><a href={`tel:${p.phone}`}>Call</a></div>)}
        {gig.booking.transport && <div className="row"><span>Driver {gig.booking.transport.driver}</span><a href={`tel:${gig.booking.transport.driver_phone}`}>Call</a></div>}
        <p className="price">{R(gig.gig.share_cents)}</p><p className="muted">Paid 24 hours after the tour ends. If the tourist cancels you keep 10 percent.</p></aside></div>
      : <p className="muted" data-testid="no-gig">No active gig. <Link to="/crew?t=board">Open the gig board</Link></p>)}
    {t === 'board' && <div className="list" data-testid="gig-board">{board?.map((g) => <div className="row" key={g.id} style={{ opacity: g.ineligible_reason ? .55 : 1 }}>
      <span><b>{g.start_date} to {g.end_date}</b>, {g.area}, {g.guests} guests, slot {g.slot}<br /><span className="muted">{g.ineligible_reason || 'You are eligible'}</span></span>
      <span><b className="mono">{R(g.share_cents)}</b> <button className="btn small" disabled={!!g.ineligible_reason} onClick={() => act(() => api(`/crew/gigs/${g.id}/accept`, { method: 'POST' }), 'Gig accepted. The tourist has been told.')} data-testid={`accept-gig-${g.id}`}>Accept</button></span></div>)}
      {board && !board.length && <p className="muted">No open gigs right now. You are notified when one is posted.</p>}</div>}
    {t === 'earnings' && <Earnings />}
    {t === 'reviews' && <MyReviews data={mine} />}
  </section></div>;
}

export function MyReviews({ data }) {
  return <div className="grid2"><div><h3>Public reviews about me</h3>{data?.reviews.map((r) => <div className="row" key={r.id}><span>{r.text || 'Rating'}</span><span className="mono">{r.rating} of 5</span></div>)}{!data?.reviews.length && <p className="muted">None yet.</p>}</div>
    <div><h3>Private warnings</h3>{data?.warnings.map((w) => <div className="err" key={w.id}>{w.text} <span className="muted">{fmt(w.at)}</span></div>)}{!data?.warnings.length && <p className="muted">None.</p>}</div></div>;
}
