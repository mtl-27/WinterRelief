import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Box, Check, ChevronDown, ChevronRight, CircleHelp, ClipboardList, Clock3, Copy, Heart, Home, MapPin, Menu, Package, Plus, Search, Snowflake, Truck, X } from 'lucide-react'
import { categories, claimBundle, createBundle, getBundles, mutateAndRefresh, updateBundleStatus } from '../data/bundles.js'
import { createBundleSynchronizer, refreshAfterActiveRequest } from '../data/bundleSync.js'
import './dashboard.css'

const statusLabel = (status) => ({ AVAILABLE: 'Available', CLAIMED: 'Claimed', PICKED_UP: 'Picked up', DELIVERED: 'Delivered' }[status] || status)

function CopyId({ label, value }) {
  const [copied, setCopied] = useState(false)
  if (!value) return <span className="identifier-value">Unavailable</span>
  const shortValue = value.length > 16 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch { setCopied(false) }
  }
  return <span className="identifier"><span className="identifier-label">{label}</span><code title={value}>{shortValue}</code><button type="button" className="copy-id" onClick={copy} aria-label={`Copy full ${label.toLowerCase()}`} title={`Copy full ${label.toLowerCase()}`}><Copy size={13} /><span>{copied ? 'Copied' : 'Copy'}</span></button></span>
}

function DashboardBrand() {
  return <a className="db-brand" href="#/"><span><Snowflake size={20} /></span>Winter<span>Relief</span></a>
}

function DemoNotice() {
  return <div className="demo-notice"><CircleHelp size={15} /><span><b>WinterRelief</b> · Bundles are managed through the connected API.</span></div>
}

function RoleSelection() {
  return <div className="role-page"><header className="db-topbar"><DashboardBrand /><a href="#/" className="db-home-link"><ArrowLeft size={16} /> Back to homepage</a></header><main className="role-main"><div className="eyebrow"><span className="eyebrow-line" /> Your community starts here</div><h1>How would you like<br /><em>to help this winter?</em></h1><p className="role-intro">Choose the space that fits the way you want to show up. You can switch roles any time.</p><div className="role-choice-grid"><a href="#/login/centre" onClick={() => sessionStorage.setItem('winterrelief-workspace', 'centre')} className="role-choice"><span className="choice-icon"><Box size={24} /></span><span className="choice-kicker">I have supplies to share</span><strong>Donation Centre</strong><small>Create winter supply bundles and keep track as volunteers pick them up.</small><span className="choice-link">Open centre dashboard <ArrowRight size={16} /></span></a><a href="#/login/volunteer" onClick={() => sessionStorage.setItem('winterrelief-workspace', 'volunteer')} className="role-choice volunteer-choice"><span className="choice-icon"><Heart size={24} /></span><span className="choice-kicker">I have time to give</span><strong>Volunteer</strong><small>Find a nearby bundle, claim a delivery and help get warmth where it’s needed.</small><span className="choice-link">Open volunteer dashboard <ArrowRight size={16} /></span></a></div><DemoNotice /></main></div>
  }

function StatTile({ icon: Icon, label, value, tone }) {
  return <div className="dash-stat"><span className={`dash-stat-icon ${tone}`}><Icon size={18} /></span><span className="dash-stat-label">{label}</span><strong>{value}</strong></div>
}

function StatusPill({ status }) {
  return <span className={`status-pill status-${status.toLowerCase()}`}><i />{statusLabel(status)}</span>
}

function BundleDetails({ bundle }) {
  return <div className="bundle-details"><div><b>Pickup address</b><span>{bundle.address}</span></div><div><b>Additional instructions</b><span>{bundle.instructions || 'No additional instructions.'}</span></div><div><b>Collection centre ID</b><CopyId label="Centre ID" value={bundle.centre} /></div><div><b>Delivery volunteer ID</b>{bundle.volunteerId ? <CopyId label="Volunteer ID" value={bundle.volunteerId} /> : <span>Awaiting a volunteer</span>}</div></div>
}

function BundleTable({ bundles, onView }) {
  if (!bundles.length) return <div className="empty-state"><span><Package size={24} /></span><b>No bundles here yet</b><small>Once a donation bundle is added, it will appear here.</small></div>
  return <div className="bundle-table-wrap"><table className="bundle-table"><thead><tr><th>Bundle</th><th>Category & quantity</th><th>Collection centre ID</th><th>Status</th><th /></tr></thead><tbody>{bundles.map((bundle) => <tr key={bundle.id}><td><b>{bundle.title}</b><CopyId label="Bundle ID" value={bundle.id} /></td><td>{bundle.category}<small>{bundle.quantity} items</small></td><td><CopyId label="Centre ID" value={bundle.centre} /></td><td><StatusPill status={bundle.status} /></td><td><button className="icon-action" onClick={() => onView(bundle)} aria-label={`View ${bundle.title}`}><ChevronRight size={18} /></button></td></tr>)}</tbody></table></div>
}

function BundleCard({ bundle, action, actionText, disabled, expanded, onToggle, onAction }) {
  return <article className="vol-bundle-card"><div className="vol-card-top"><span className="vol-category"><Package size={15} /> {bundle.category}</span><StatusPill status={bundle.status} /></div><h3>{bundle.title}</h3><CopyId label="Bundle ID" value={bundle.id} /><div className="vol-card-meta"><span><Box size={15} /> {bundle.quantity} items</span><span><Home size={15} /> Centre <CopyId label="Centre ID" value={bundle.centre} /></span><span><MapPin size={15} /> {bundle.address}</span></div><button className="detail-toggle" onClick={onToggle}>{expanded ? 'Hide pickup details' : 'View pickup details'} <ChevronDown size={15} className={expanded ? 'chevron-up' : ''} /></button>{expanded && <BundleDetails bundle={bundle} />}{action && <button className="button dash-action" disabled={disabled} onClick={onAction}>{actionText}<ArrowRight size={16} /></button>}</article>
}

function DashboardShell({ role, nav, active, setActive, children, user, onSignOut }) {
  const [mobileNav, setMobileNav] = useState(false)
  const isCentre = role === 'centre'
  const profileName = user?.claims?.name || user?.claims?.given_name
  const firstName = typeof profileName === 'string' ? profileName.trim().split(/\s+/)[0] : ''
  const subject = user?.claims?.sub || ''
  const avatarText = firstName ? firstName.slice(0, 2).toUpperCase() : isCentre ? 'DC' : 'VO'
  return <div className="dashboard-layout"><aside className={`dash-sidebar ${mobileNav ? 'sidebar-open' : ''}`}><DashboardBrand /><div className="sidebar-workspace"><span className="workspace-avatar">{isCentre ? <Box size={17} /> : avatarText}</span><span><b>{isCentre ? 'Donation centre' : firstName || 'Volunteer'}</b><small>{isCentre ? 'Donation centre' : 'Volunteer'}</small>{subject && <CopyId label="Account ID" value={subject} />}</span><ChevronDown size={15} /></div><span className="sidebar-label">WORKSPACE</span><nav className="sidebar-nav" aria-label="Dashboard navigation">{nav.map(({ id, label, icon: Icon }) => <button key={id} className={active === id ? 'active' : ''} onClick={() => { setActive(id); setMobileNav(false) }}><Icon size={17} />{label}{id === 'create' && <Plus className="nav-plus" size={15} />}</button>)}</nav><div className="sidebar-spacer" /><div className="sidebar-help"><span><CircleHelp size={16} /></span><b>Need a hand?</b><small>Find available bundles and keep delivery details up to date.</small></div><a className="sidebar-home" href="#/"><ArrowLeft size={16} />Return to homepage</a><div className="sidebar-demo"><span className="live-dot" /> CONNECTED</div></aside><div className="dashboard-content"><header className="dash-header"><button className="dash-menu" onClick={() => setMobileNav(!mobileNav)} aria-label="Toggle dashboard navigation">{mobileNav ? <X size={19} /> : <Menu size={19} />}</button><div className="breadcrumb">WinterRelief <ChevronRight size={14} /> {isCentre ? 'Donation centre' : 'Volunteer'}</div><div className="dash-header-right"><button className="sidebar-home" onClick={onSignOut}>Sign out</button><span className="profile-avatar">{avatarText}</span></div></header><main className="dash-main">{children}</main></div></div>
}

function CentreForm({ onCancel, onSubmit, error, loading }) {
  const [form, setForm] = useState({ title: '', category: '', quantity: '', address: '', instructions: '' })
  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value })
  const submit = (event) => { event.preventDefault(); onSubmit({ ...form, quantity: Number(form.quantity) }) }
  return <section className="dash-panel form-panel"><div className="panel-heading"><div><span className="panel-eyebrow">ADD TO YOUR COMMUNITY</span><h2>Create donation bundle</h2><p>Share the details volunteers need to collect and deliver your supplies.</p></div><span className="form-step">NEW BUNDLE <b>·</b> 01</span></div>{error && <div className="inline-error" role="alert">{error}</div>}<form className="bundle-form" onSubmit={submit}><label>Bundle title<input name="title" value={form.title} onChange={update} placeholder="e.g. Warm layers for families" required minLength="3" maxLength="70" /></label><label>Items category<select name="category" value={form.category} onChange={update} required><option value="" disabled>Select a category</option>{categories.map((category) => <option key={category}>{category}</option>)}</select></label><label>Quantity<input name="quantity" type="number" min="1" max="5000" value={form.quantity} onChange={update} placeholder="Number of items" required /></label><label className="full-field">Complete pickup address<textarea name="address" value={form.address} onChange={update} placeholder="Street address, neighborhood, city" required minLength="8" maxLength="200" rows="3" /></label><label className="full-field">Additional instructions <span className="optional-label">Optional</span><textarea name="instructions" value={form.instructions} onChange={update} placeholder="Pickup window, entrance details, who to ask for…" maxLength="300" rows="3" /></label><div className="form-footer"><small><span className="required-star">*</span> Required fields. Bundle starts as AVAILABLE.</small><div><button className="button button-quiet" type="button" onClick={onCancel}>Cancel</button><button className="button" type="submit" disabled={loading}>{loading ? 'Creating…' : 'Create bundle'} <ArrowRight size={16} /></button></div></div></form></section>
}

function CentreDashboard({ route, user, onSignOut }) {
  const [bundles, setBundles] = useState([])
  const [active, setActive] = useState(route === 'create' ? 'create' : route === 'all-bundles' ? 'bundles' : 'overview')
  const [selected, setSelected] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const refreshRequest = useRef(null)
  const refresh = async () => {
    if (refreshRequest.current) return refreshRequest.current
    const request = getBundles()
    refreshRequest.current = request
    try {
      const latest = await request
      setBundles(latest)
      setError('')
      return latest
    } finally {
      if (refreshRequest.current === request) refreshRequest.current = null
    }
  }
  useEffect(() => {
    let mounted = true
    const synchronizer = createBundleSynchronizer(refresh, (err) => { if (mounted) setError(err.message || 'Could not refresh bundles.') })
    setLoading(true)
    void synchronizer.refresh().finally(() => { if (mounted) setLoading(false) })
    const stop = synchronizer.start()
    return () => { mounted = false; stop() }
  }, [])
  const stats = [{ label: 'Total bundles created', value: bundles.length, icon: Package, tone: 'tone-blue' }, { label: 'Available bundles', value: bundles.filter((b) => b.status === 'AVAILABLE').length, icon: Box, tone: 'tone-slate' }, { label: 'Claimed bundles', value: bundles.filter((b) => b.status === 'CLAIMED').length, icon: Truck, tone: 'tone-blush' }, { label: 'Delivered bundles', value: bundles.filter((b) => b.status === 'DELIVERED').length, icon: Check, tone: 'tone-green' }]
  const filtered = active === 'bundles' ? bundles : bundles.slice(0, 5)
  const nav = [{ id: 'overview', label: 'Overview', icon: Home }, { id: 'bundles', label: 'All bundles', icon: ClipboardList }, { id: 'create', label: 'Create a bundle', icon: Plus }]
  const submit = async (details) => {
    if (loading) return
    setLoading(true); setError(''); setNotice('')
    try { const created = await createBundle(details); await refreshAfterActiveRequest(refresh, () => refreshRequest.current); setNotice(`${created.title} is now available for volunteers.`); setActive('bundles') }
    catch (err) { setError(err.message || 'Could not create this bundle.') }
    finally { setLoading(false) }
  }
  return <DashboardShell role="centre" nav={nav} active={active} setActive={(value) => { setActive(value); setNotice(''); setError('') }} user={user} onSignOut={onSignOut}><div className="page-heading"><div><span className="panel-eyebrow">DONATION CENTRE WORKSPACE</span><h1>{active === 'create' ? 'Create a bundle' : active === 'bundles' ? 'Your donation bundles' : 'Your winter bundles'}</h1><p>{active === 'create' ? 'A few details help volunteers collect your supplies smoothly.' : 'Track how your winter supplies are moving through the community.'}</p></div><button className="button" onClick={() => { setActive('create'); setNotice('') }}><Plus size={17} /> Create donation bundle</button></div>
    {notice && <div className="success-banner" role="status"><Check size={17} />{notice}</div>}
    {active === 'create' ? <CentreForm onCancel={() => setActive('overview')} onSubmit={submit} error={error} loading={loading} /> : <>{active === 'overview' && <div className="stats-grid">{stats.map((item) => <StatTile {...item} key={item.label} />)}</div>}<section className="dash-panel"><div className="panel-heading list-heading"><div><span className="panel-eyebrow">{active === 'overview' ? 'RECENT ACTIVITY' : 'BUNDLE TRACKER'}</span><h2>{active === 'overview' ? 'Your latest bundles' : 'All donation bundles'}</h2><p>Track each bundle from the centre to its final delivery.</p></div><span className="results-count">{bundles.length} total</span></div><BundleTable bundles={filtered} onView={setSelected} /></section></>}
    <p className="page-footnote"><Clock3 size={14} /> Statuses update as volunteers claim and complete deliveries in this shared browser demo.</p>
    {selected && <div className="modal-backdrop" role="presentation" onClick={() => setSelected(null)}><section className="detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title" onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={() => setSelected(null)} aria-label="Close details"><X size={18} /></button><span className="panel-eyebrow">BUNDLE DETAILS</span><h2 id="detail-title">{selected.title}</h2><CopyId label="Bundle ID" value={selected.id} /><div className="modal-status"><StatusPill status={selected.status} /></div><div className="modal-info"><div><b>Category & quantity</b><span>{selected.category} · {selected.quantity} items</span></div><BundleDetails bundle={selected} /></div></section></div>}
    </DashboardShell>
}

function VolunteerDashboard({ route, user, onSignOut }) {
  const [bundles, setBundles] = useState([])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All categories')
  const [active, setActive] = useState(route === 'my-deliveries' ? 'deliveries' : 'browse')
  const [expanded, setExpanded] = useState('')
  const [message, setMessage] = useState({ type: '', text: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const refreshRequest = useRef(null)
  const refresh = async () => {
    if (refreshRequest.current) return refreshRequest.current
    const request = getBundles()
    refreshRequest.current = request
    try {
      const latest = await request
      setBundles(latest)
      setError('')
      return latest
    } finally {
      if (refreshRequest.current === request) refreshRequest.current = null
    }
  }
  useEffect(() => {
    let mounted = true
    const synchronizer = createBundleSynchronizer(refresh, (err) => { if (mounted) setError(err.message || 'Could not refresh bundles.') })
    setLoading(true)
    void synchronizer.refresh().finally(() => { if (mounted) setLoading(false) })
    const stop = synchronizer.start()
    return () => { mounted = false; stop() }
  }, [])
  const volunteerId = user?.claims?.sub
  const available = useMemo(() => bundles.filter((bundle) => bundle.status === 'AVAILABLE' && (category === 'All categories' || bundle.category === category) && `${bundle.title} ${bundle.id} ${bundle.centre} ${bundle.address} ${bundle.category}`.toLowerCase().includes(query.toLowerCase())), [bundles, category, query])
  const claimed = bundles.filter((bundle) => bundle.volunteerId === volunteerId && bundle.status !== 'AVAILABLE')
  const nav = [{ id: 'browse', label: 'Browse bundles', icon: Search }, { id: 'deliveries', label: 'My deliveries', icon: Truck }]
  const claim = async (bundle) => {
    if (loading) return
    setLoading(true); setMessage({ type: '', text: '' })
    try {
      const outcome = await mutateAndRefresh(() => claimBundle(bundle.id), () => refreshAfterActiveRequest(refresh, () => refreshRequest.current))
      if (outcome.conflict) setMessage({ type: 'error', text: 'This bundle status changed. The latest status has been refreshed.' })
      else { setActive('deliveries'); setMessage({ type: 'success', text: `${bundle.title} has been claimed successfully.` }) }
    } catch (err) { setMessage({ type: 'error', text: err.message }) }
    finally { setLoading(false) }
  }
  const advance = async (bundle) => {
    if (loading) return
    const next = bundle.status === 'CLAIMED' ? 'PICKED_UP' : 'DELIVERED'
    setMessage({ type: '', text: '' })
    setLoading(true)
    try {
      const outcome = await mutateAndRefresh(() => updateBundleStatus(bundle.id, next), () => refreshAfterActiveRequest(refresh, () => refreshRequest.current))
      setMessage(outcome.conflict
        ? { type: 'error', text: 'This bundle status changed. The latest status has been refreshed.' }
        : { type: 'success', text: next === 'PICKED_UP'
          ? `${bundle.title} has been marked as picked up.`
          : `${bundle.title} has been marked as delivered.` })
    }
    catch (err) { setMessage({ type: 'error', text: err.message }) }
    finally { setLoading(false) }
  }
  const profileName = user?.claims?.name || user?.claims?.given_name
  const firstName = typeof profileName === 'string' ? profileName.trim().split(/\s+/)[0] : ''
  return <DashboardShell role="volunteer" nav={nav} active={active} setActive={(value) => { setActive(value); setMessage({ type: '', text: '' }) }} user={user} onSignOut={onSignOut}><div className="welcome-banner"><div><span className="panel-eyebrow">YOUR VOLUNTEER SPACE</span><h1>{firstName ? `Welcome back, ${firstName}!` : 'Welcome back!'}</h1><p>A little of your time can bring a lot of warmth to a neighbor.</p></div><div className="welcome-art"><Snowflake size={54} /><Heart size={19} /></div></div>
    {error && <div className="error-banner" role="alert">{error}</div>}{message.text && <div className={`${message.type === 'error' ? 'error-banner' : 'success-banner'}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.type === 'error' ? <CircleHelp size={17} /> : <Check size={17} />}{message.text}</div>}
    {active === 'browse' ? <section className="dash-panel browse-panel"><div className="panel-heading list-heading"><div><span className="panel-eyebrow">READY FOR A KIND HAND</span><h2>Available bundles</h2><p>Find supplies waiting for a volunteer in your community.</p></div><span className="results-count">{available.length} available</span></div><div className="bundle-filters"><label className="search-box"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name, centre or location" aria-label="Search bundles" /></label><select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category"><option>All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></div>{loading && <div className="loading-state">Updating bundle…</div>}{available.length ? <div className="vol-bundle-grid">{available.map((bundle) => <BundleCard key={bundle.id} bundle={bundle} action disabled={loading} actionText="Claim delivery" onAction={() => claim(bundle)} expanded={expanded === bundle.id} onToggle={() => setExpanded(expanded === bundle.id ? '' : bundle.id)} />)}</div> : <div className="empty-state"><span><Search size={23} /></span><b>{query || category !== 'All categories' ? 'No matching bundles found' : 'All caught up for now'}</b><small>{query || category !== 'All categories' ? 'Try a different search or category.' : 'New bundles will show here as centres list winter supplies.'}</small></div>}</section> : <section className="dash-panel browse-panel"><div className="panel-heading list-heading"><div><span className="panel-eyebrow">YOUR KINDNESS IN MOTION</span><h2>My deliveries</h2><p>Keep each delivery moving from pickup to its final destination.</p></div><span className="results-count">{claimed.filter((bundle) => bundle.status !== 'DELIVERED').length} in progress</span></div>{claimed.length ? <div className="vol-bundle-grid">{claimed.map((bundle) => <BundleCard key={bundle.id} bundle={bundle} action={bundle.status !== 'DELIVERED'} disabled={loading} actionText={bundle.status === 'CLAIMED' ? 'Mark as picked up' : 'Mark as delivered'} onAction={() => advance(bundle)} expanded={expanded === bundle.id} onToggle={() => setExpanded(expanded === bundle.id ? '' : bundle.id)} />)}</div> : <div className="empty-state"><span><Truck size={23} /></span><b>No deliveries claimed yet</b><small>Browse available bundles and claim one to get started.</small><button className="text-link" onClick={() => setActive('browse')}>Browse bundles <ArrowRight size={15} /></button></div>}</section>}
    <p className="page-footnote"><Heart size={14} /> Thank you for making warmth travel a little farther.</p></DashboardShell>
}

export default function DashboardApp({ route, user, onSignOut }) {
  if (route === 'roles') return <RoleSelection />
  if (route === 'centre' || route === 'create' || route === 'all-bundles') return <CentreDashboard route={route} user={user} onSignOut={onSignOut} />
  if (route === 'volunteer' || route === 'my-deliveries') return <VolunteerDashboard route={route} user={user} onSignOut={onSignOut} />
  return <RoleSelection />
}



