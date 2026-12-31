import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, R, unitName, catName } from '../api';
import { useData } from './Public.jsx';
import { Field } from './Auth.jsx';
import { Earnings, MyReviews } from './Crew.jsx';

export function OperatorHome() {
  const [sp] = useSearchParams(); const t = sp.get('t') || 'bookings'; const [h, load] = useData('/operator/home'); const [msg, setMsg] = useState('');
  const [mine] = useData('/me/reviews'); const isT = h?.operator.category === 'TRANSPORT'; const isA = h?.operator.category === 'ACCOMMODATION';
  const [fleet, loadFleet] = useData('/operator/fleet'); const [blocked, loadBlocked] = useData('/operator/blocked-dates');
  const [pr, setPr] = useState({ new_price_rands: '', reason: '' }); const [asg, setAsg] = useState({}); const [blk, setBlk] = useState('');
  const [veh, setVeh] = useState({ label: '', registration: '', seats: 4, disc_expires: '' }); const [drv, setDrv] = useState({ name: '', phone: '', licence_expires: '', pdp_expires: '' });
  const act = async (fn, ok) => { setMsg(''); try { await fn(); setMsg(ok); load(); loadFleet(); loadBlocked(); } catch (x) { setMsg(x.message); } };
  if (!h) return <div className="wrap"><p>Loading</p></div>;
  const tabs = [['bookings', 'Bookings'], ['listings', 'Listings'], ...(isT ? [['fleet', 'Fleet and drivers']] : []), ...(isA ? [['availability', 'Availability']] : []), ['earnings', 'Earnings'], ['reviews', 'Reviews']];
  return <div className="wrap fade"><section>
    <div className="kicker">{catName(h.operator.category)}</div><h1 style={{ fontSize: '2.8rem' }}>{h.operator.name}</h1>
    <div className="tabs">{tabs.map(([k, l]) => <Link key={k} to={`/operator?t=${k}`} className={`btn small ${t === k ? '' : 'ghost'}`} style={{ border: 0 }} data-testid={`op-tab-${k}`}>{l}</Link>)}<Link to="/pending" className="btn small ghost" style={{ border: 0 }} data-testid="op-tab-docs">Documents</Link></div>
    {msg && <div className="okmsg" data-testid="op-msg">{msg}</div>}
    {t === 'bookings' && <div className="list" data-testid="op-bookings">{h.bookings.map((b) => <div className="row" key={b.ref}><div><b className="mono">{b.ref}</b> <span className="tag">{b.status}</span> {b.start_date} to {b.end_date}, {b.guests} guests<br />
      <span className="muted">{b.lines.map((l) => `${l.label}, you receive ${R(l.operator_payout_cents)}`).join('. ')}. Guests: {b.guest_names.join(', ')}</span>
      {isT && b.status === 'PAID' && (b.transport ? <div>Assigned: {b.transport.driver}, {b.transport.vehicle}</div> : <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <select onChange={(e) => setAsg({ ...asg, driver_id: e.target.value })} data-testid="assign-driver-select"><option value="">Driver</option>{fleet?.drivers.filter((d) => d.status === 'VERIFIED').map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <select onChange={(e) => setAsg({ ...asg, vehicle_id: e.target.value })} data-testid="assign-vehicle-select"><option value="">Vehicle</option>{fleet?.vehicles.filter((v) => v.status === 'VERIFIED').map((v) => <option key={v.id} value={v.id}>{v.label} {v.registration}</option>)}</select>
        <button className="btn small" onClick={() => act(() => api(`/operator/bookings/${b.ref}/assign`, { method: 'POST', body: asg }), 'Driver assigned. The tourist was told.')} data-testid="assign-btn">Assign</button></div>)}</div>
      {!b.acknowledged && b.status === 'PAID' && <button className="btn small ghost" onClick={() => act(() => api(`/operator/bookings/${b.ref}/ack`, { method: 'POST' }), 'Acknowledged.')} data-testid="ack-btn">Acknowledge</button>}</div>)}
      {!h.bookings.length && <p className="muted">No bookings for {h.operator.name} yet. Once a traveller includes your listing in a trip, it appears here automatically.</p>}</div>}
    {t === 'listings' && <div className="split"><div className="list">{h.listings.map((l) => <div className="row" key={l.id}><span><b>{l.name}</b> <span className="tag">{l.status}</span></span><span className="mono">{R(l.price_cents)} {unitName(l.unit)}</span></div>)}
      <h3 style={{ marginTop: 24 }}>Pending changes</h3>{h.price_requests.map((p) => <div className="row" key={p.id}><span>{R(p.old_cents)} to {R(p.new_cents)}</span><span className="tag">{p.status}</span></div>)}
      <h3 style={{ marginTop: 24 }}>Past 6 months baseline (before Bak2Roots)</h3>
      {h.baseline_records?.length ? (
        <div className="table-wrap" data-testid="op-baseline-table">
          <table>
            <thead><tr><th>Month</th><th>Revenue</th><th>Bookings</th><th>Foot traffic</th></tr></thead>
            <tbody>
              {h.baseline_records.map((m) => (
                <tr key={m.month}><td>{m.month}</td><td className="mono">{R(m.revenue_cents || 0)}</td><td>{m.bookings ?? 0}</td><td>{m.foot_traffic ?? '—'}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="mono muted" style={{ fontSize: '.84rem', marginTop: 8 }}>
            Total — Revenue: <b>{R(h.baseline_totals?.revenue_cents || 0)}</b> | Bookings: <b>{h.baseline_totals?.bookings ?? '—'}</b>{h.baseline_totals?.foot_traffic != null ? ` | Foot traffic: ${h.baseline_totals.foot_traffic}` : ''}
          </p>
        </div>
      ) : (
        <p className="mono">{h.baseline.map((m) => R(m)).join('  ')}</p>
      )}</div>
      <div className="summary"><h3>Request a price change</h3><Field label="New price in rand" type="number" value={pr.new_price_rands} onChange={(e) => setPr({ ...pr, new_price_rands: e.target.value })} testid="price-new" />
        <Field label="Reason" value={pr.reason} onChange={(e) => setPr({ ...pr, reason: e.target.value })} testid="price-reason" />
        <button className="btn" onClick={() => act(() => api('/operator/price-requests', { method: 'POST', body: { listing_id: h.listings[0].id, new_price_rands: +pr.new_price_rands, reason: pr.reason } }), 'Sent to admins for approval.')} data-testid="price-request-btn">Request a change</button></div></div>}
    {t === 'fleet' && <div className="grid2"><div><h3>Vehicles</h3>{fleet?.vehicles.map((v) => <div className="row" key={v.id}><span>{v.label} {v.registration}, {v.seats} seats, disc {v.disc_expires.slice(0, 10)}</span><span className="tag">{v.status}</span></div>)}
      <Field label="Label" value={veh.label} onChange={(e) => setVeh({ ...veh, label: e.target.value })} testid="veh-label" /><Field label="Registration" value={veh.registration} onChange={(e) => setVeh({ ...veh, registration: e.target.value })} testid="veh-reg" />
      <Field label="Seats" type="number" value={veh.seats} onChange={(e) => setVeh({ ...veh, seats: +e.target.value })} testid="veh-seats" /><Field label="Licence disc expiry" type="date" value={veh.disc_expires} onChange={(e) => setVeh({ ...veh, disc_expires: e.target.value })} testid="veh-disc" />
      <button className="btn small" onClick={() => act(() => api('/operator/vehicles', { method: 'POST', body: veh }), 'Vehicle sent for verification.')} data-testid="add-vehicle-btn">Add vehicle</button></div>
      <div><h3>Drivers</h3>{fleet?.drivers.map((d) => <div className="row" key={d.id}><span>{d.name}, licence {d.licence_expires.slice(0, 10)}, PDP {d.pdp_expires.slice(0, 10)}</span><span className="tag">{d.status}</span></div>)}
        <Field label="Name" value={drv.name} onChange={(e) => setDrv({ ...drv, name: e.target.value })} testid="drv-name" /><Field label="Phone" value={drv.phone} onChange={(e) => setDrv({ ...drv, phone: e.target.value })} testid="drv-phone" />
        <Field label="Licence expiry" type="date" value={drv.licence_expires} onChange={(e) => setDrv({ ...drv, licence_expires: e.target.value })} testid="drv-licence" /><Field label="PDP expiry" type="date" value={drv.pdp_expires} onChange={(e) => setDrv({ ...drv, pdp_expires: e.target.value })} testid="drv-pdp" />
        <button className="btn small" onClick={() => act(() => api('/operator/drivers', { method: 'POST', body: drv }), 'Driver sent for verification.')} data-testid="add-driver-btn">Add driver</button></div></div>}
    {t === 'availability' && <div style={{ maxWidth: 480 }}><Field label="Block a date" type="date" value={blk} onChange={(e) => setBlk(e.target.value)} testid="block-date-input" />
      <button className="btn small" onClick={() => act(() => api('/operator/blocked-dates', { method: 'POST', body: { date: blk } }), 'Date blocked.')} data-testid="block-date-btn">Block dates</button>
      <p className="mono">{blocked?.map((b) => b.date).join('  ')}</p></div>}
    {t === 'earnings' && <Earnings showDownloads />}
    {t === 'reviews' && <MyReviews data={mine} />}
  </section></div>;
}
