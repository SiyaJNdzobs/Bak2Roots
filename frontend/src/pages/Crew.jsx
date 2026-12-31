import React, { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, R, fmt, src, fileUrl, catName } from '../api';
import { useAuth } from '../App.jsx';
import { useData } from './Public.jsx';
import { Field } from './Auth.jsx';

export function WaIcon({ size = 18 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.79 13.97c-.24.68-1.42 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.17-4.94-4.37-.14-.2-1.18-1.57-1.18-3s.75-2.13 1.02-2.42c.27-.29.58-.36.77-.36.2 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.14.14-.29.3-.13.58.17.29.74 1.22 1.59 1.98 1.09.97 2.01 1.27 2.3 1.41.29.15.46.12.63-.07.17-.2.72-.84.91-1.13.19-.29.39-.24.65-.14.27.1 1.69.8 1.98.94.29.15.48.22.55.34.07.12.07.7-.17 1.38z" />
    </svg>
  );
}

export function RouteSnapshot() {
  const { ref } = useParams();
  const [data, , err] = useData(`/route/${encodeURIComponent(ref || '')}`, [ref]);
  const [copied, setCopied] = useState(false);
  if (err) return <div className="wrap fade"><section><div className="err">{err.message || 'Route snapshot not found.'}</div><p><Link className="btn ghost small" to="/">Back to Bak2Roots</Link></p></section></div>;
  if (!data) return <div className="wrap fade"><section><p className="muted">Loading route snapshot...</p></section></div>;
  const copyMsg = () => { navigator.clipboard?.writeText(data.whatsapp_message).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); };
  const waHref = `https://wa.me/?text=${encodeURIComponent(data.whatsapp_message || '')}`;
  return (
    <div className="wrap fade" data-testid="route-snapshot-page">
      <section>
        <div className="route-hero">
          <div className="kicker" style={{ color: '#F29B6B' }}>{data.community} Informal Operators • Route Snapshot</div>
          <h1 style={{ margin: '6px 0 8px', color: '#fff', fontSize: 'clamp(1.7rem, 4vw, 2.4rem)' }}>Booking <span className="mono">{data.ref}</span></h1>
          <p style={{ margin: 0, color: '#DCE8E6', fontSize: '.94rem' }}>
            {data.start_date} to {data.end_date} ({data.days} day{data.days > 1 ? 's' : ''}) • {data.visitor_origin} • Arrival {data.arrival_date} at {data.arrival_time}
          </p>
          <div className="wa-actions" style={{ marginTop: 16 }}>
            <a className="btn btn-wa" href={waHref} target="_blank" rel="noreferrer" data-testid="snap-wa-share"><WaIcon /> Share on WhatsApp</a>
            {data.route_url && <a className="btn" style={{ background: '#fff', color: '#143532' }} href={data.route_url} target="_blank" rel="noreferrer">Open Google Maps Route</a>}
            {data.tier2_group_url && <a className="btn ghost" style={{ borderColor: 'rgba(255,255,255,.45)', color: '#fff' }} href={data.tier2_group_url} target="_blank" rel="noreferrer">Join Tier 2 Group</a>}
            <button type="button" className="btn ghost small" style={{ borderColor: 'rgba(255,255,255,.45)', color: '#fff' }} onClick={copyMsg}>{copied ? 'Copied!' : 'Copy Details'}</button>
          </div>
        </div>

        <div className="grid3" style={{ marginTop: 18 }}>
          <div className="stat"><span className="muted">Visitors</span><b style={{ fontSize: '1.05rem' }}>{data.visitor_origin}</b></div>
          <div className="stat"><span className="muted">Arrival Window</span><b style={{ fontSize: '1.05rem' }}>{data.arrival_date} • {data.arrival_time}</b></div>
          <div className="stat"><span className="muted">Scheduled Stops</span><b style={{ fontSize: '1.05rem' }}>{data.stops?.length || 0} stop{(data.stops?.length || 0) === 1 ? '' : 's'}</b></div>
        </div>

        {data.map_embed_url && (
          <div className="card" style={{ marginTop: 18, padding: 12 }}>
            <h3 style={{ margin: '2px 0 10px' }}>Route Map Preview</h3>
            <iframe title="Tour route map" src={data.map_embed_url} style={{ width: '100%', height: 280, border: '1px solid var(--line)', borderRadius: 10 }} loading="lazy" />
          </div>
        )}

        <h2 style={{ marginTop: 26, marginBottom: 12 }}>Estimated Stops &amp; Requirements</h2>
        <div className="route-stops">
          {data.stops?.map((s, i) => (
            <div className="route-stop" key={i}>
              {s.image && <img src={src(s.image)} alt={s.name} loading="lazy" />}
              <div className="route-stop-body">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                  <span className="tag ok">Stop {i + 1}</span>
                  <span className="tag">{catName(s.category)}</span>
                  {s.est_time && <span className="tag warn">Day {s.day_number} • {s.est_time}</span>}
                </div>
                <h3 style={{ margin: '4px 0' }}>{s.name}</h3>
                {s.address && <p className="muted" style={{ margin: '2px 0 6px', fontSize: '.88rem' }}><b>Location:</b> {s.address}</p>}
                {s.requirement && <div className="route-req"><b>Requirement:</b> {s.requirement}</div>}
                {s.directions_url && <p style={{ margin: '8px 0 0' }}><a className="btn small ghost" href={s.directions_url} target="_blank" rel="noreferrer">Open Directions</a></p>}
              </div>
            </div>
          ))}
        </div>
        <p className="muted" style={{ fontSize: '.82rem', marginTop: 18 }}>Privacy note: This snapshot contains route and timing details only. No personal guest details are included.</p>
      </section>
    </div>
  );
}

export function Earnings({ path = '/earnings', showDownloads = false }) {
  const [e, load] = useData(path);
  const totalNet = (e || []).filter((x) => x.status !== 'CANCELLED').reduce((a, x) => a + (x.amount_cents || 0), 0);
  const paidNet = (e || []).filter((x) => x.status === 'PAID').reduce((a, x) => a + (x.amount_cents || 0), 0);
  const schedNet = (e || []).filter((x) => x.status === 'SCHEDULED' || x.status === 'SENDING').reduce((a, x) => a + (x.amount_cents || 0), 0);
  return <div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
      {showDownloads && <>
        <a className="btn small" href={fileUrl('/operator/earnings/report.pdf')} data-testid="op-download-pdf">Download Payout Statement (PDF)</a>
        <a className="btn small ghost" href={fileUrl('/operator/earnings/report.csv')} data-testid="op-download-csv">Download Payout Statement (CSV)</a>
      </>}
      <button type="button" className="btn small ghost" onClick={load} data-testid="refresh-earnings-btn">Refresh status</button>
    </div>
    {e?.length > 0 && (
      <div className="grid3" style={{ marginBottom: 16 }}>
        <div className="stat"><span className="muted">Total Earned</span><b>{R(totalNet)}</b></div>
        <div className="stat"><span className="muted">Paid Out</span><b>{R(paidNet)}</b></div>
        <div className="stat"><span className="muted">Scheduled</span><b>{R(schedNet)}</b></div>
      </div>
    )}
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
      {e && !e.length && <p className="muted">No earnings yet. Once a traveller books your service, earnings appear here automatically.</p>}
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
    <div className="tabs">{[['gig', 'My gig'], ['board', 'Gig board'], ['earnings', 'Earnings'], ['reviews', 'Reviews and warnings']].map(([k, l]) => <Link key={k} to={`/crew?t=${k}`} className={`btn small ${t === k ? '' : 'ghost'}`} style={{ border: 0 }} data-testid={`crew-tab-${k}`}>{l}</Link>)}<Link to="/pending" className="btn small ghost" style={{ border: 0 }} data-testid="crew-tab-docs">Documents</Link></div>
    {msg && <div className="okmsg" data-testid="crew-msg">{msg}</div>}
    {drops?.map((d) => <div className="card tint" key={d.id}>A colleague asked you to take over a gig. <button className="btn small" onClick={() => act(() => api(`/crew/drops/${d.id}/confirm`, { method: 'POST' }), 'Gig moved to you.')} data-testid="confirm-drop-btn">Confirm</button></div>)}
    {t === 'gig' && gig === null && !board && <p className="muted">Loading</p>}
    {t === 'gig' && (board || gig) && (gig ? <div className="split" data-testid="my-gig"><div>
      <h2 className="mono">{gig.booking.ref}</h2><p>{gig.booking.start_date} to {gig.booking.end_date}, {gig.booking.guests} guests. Arrival by {gig.booking.arrival.mode.toLowerCase()} at {gig.booking.arrival.place} {gig.booking.arrival.time}.</p>
      {gig.sos.filter((s) => s.status !== 'RESOLVED').map((s) => <div className="err" key={s.id} data-testid="crew-sos-alert"><b>SOS from {s.tourist_name}</b> at {fmt(s.at)}. {s.lat != null && <a href={`https://maps.google.com/?q=${s.lat},${s.lng}`}>Open location</a>}
        <p><a className="btn small" href={`tel:${s.tourist_phone}`}>Call tourist</a> <a className="btn small" href="tel:10111">Police 10111</a> <a className="btn small" href="tel:10177">Ambulance 10177</a> {s.status === 'SENT' && <button className="btn small danger" onClick={() => act(() => api(`/sos/${s.id}/respond`, { method: 'POST' }), 'Tourist told you are responding.')} data-testid="sos-respond-btn">I am responding</button>}</p>
        {s.status === 'RESPONDING' && <button className="btn small ghost" onClick={() => { const n = window.prompt('Incident note'); n && act(() => api(`/sos/${s.id}/note`, { method: 'POST', body: { text: n } }), 'Note saved.'); }}>Log incident note</button>}</div>)}
      <h3 style={{ marginTop: 18, marginBottom: 10 }}>Itinerary &amp; Stops</h3>
      <div className="route-stops">
        {gig.booking.lines.map((l, i) => (
          <div className="route-stop" key={i}>
            {l.image && <img src={src(l.image)} alt={l.name} loading="lazy" />}
            <div className="route-stop-body">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                <span className="tag ok">Stop {i + 1}</span>
                {l.est_time && <span className="tag warn">Day {l.day_number} • {l.est_time}</span>}
              </div>
              <h4 style={{ margin: '2px 0 4px', fontSize: '1.02rem' }}>{l.name}</h4>
              <p className="muted" style={{ margin: '0 0 6px', fontSize: '.86rem' }}>{l.label}{l.address ? ` — ${l.address}` : ''}</p>
              {l.requirement && <div className="route-req"><b>Requirement:</b> {l.requirement}</div>}
              {l.directions_url && <p style={{ margin: '8px 0 0' }}><a className="dir-link" href={l.directions_url} target="_blank" rel="noreferrer">Open Directions</a></p>}
            </div>
          </div>
        ))}
      </div>

      <h3 style={{ marginTop: 24 }}>Guests</h3><p>{gig.booking.guest_names.join(', ')}</p>

      <div className="card tint" style={{ marginTop: 18, marginBottom: 18 }}>
        <div className="kicker">Share Route &amp; Details</div>
        <p className="muted" style={{ fontSize: '.86rem', margin: '4px 0 12px' }}>
          Tap the WhatsApp button to send the neatly formatted route snapshot and Google Maps link to any contact or the Informal Operators group. No personal guest details are shared.
        </p>
        <div className="wa-actions">
          {user.role === 'GUIDE' && (
            <a
              className="btn btn-wa"
              target="_blank"
              rel="noreferrer"
              href={`https://wa.me/?text=${encodeURIComponent(gig.booking.tier2_whatsapp_message || `Bak2Roots route ${gig.booking.ref}\n${gig.booking.route_url || ''}`)}`}
              data-testid="share-route-btn"
            >
              <WaIcon /> Share on WhatsApp
            </a>
          )}
          <Link className="btn ghost small" to={`/route/${gig.booking.ref}`} target="_blank" rel="noreferrer" data-testid="view-snapshot-btn">
            View Route Snapshot
          </Link>
          {gig.booking.route_url && (
            <a className="btn ghost small" href={gig.booking.route_url} target="_blank" rel="noreferrer" data-testid="open-route-btn">
              Google Maps Route
            </a>
          )}
          {user.role === 'GUIDE' && gig.booking.tier2_group_url && (
            <a className="btn ghost small" href={gig.booking.tier2_group_url} target="_blank" rel="noreferrer" data-testid="open-tier2-group-btn">
              Open Tier 2 Group
            </a>
          )}
          <a className="btn ghost small" href={fileUrl(`/bookings/${gig.booking.ref}/itinerary.pdf`)}>Download Itinerary PDF</a>
        </div>
        {user.role === 'GUIDE' && gig.booking.tier2_whatsapp_message && (
          <details style={{ marginTop: 12 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: '.86rem', color: 'var(--sea)' }}>Preview formatted WhatsApp message</summary>
            <pre className="wa-preview">{gig.booking.tier2_whatsapp_message}</pre>
          </details>
        )}
      </div>

      <p style={{ marginTop: 0 }}>
        <button className="btn" onClick={() => act(() => api(`/crew/gigs/${gig.gig.id}/arrived`, { method: 'POST' }), 'Marked as arrived.')} data-testid="arrived-btn">I have arrived</button>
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
