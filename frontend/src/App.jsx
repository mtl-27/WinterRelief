import { ArrowDownRight, ArrowRight, ArrowUpRight, Box, Check, Heart, Leaf, MapPin, Menu, Package, Snowflake, Truck, Users, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import DashboardApp from './components/DashboardApp.jsx'
import { enrollAsVolunteer } from './enrollment.js'
import { confirmSignUp, getAuthenticatedUser, Hub, signIn, signInWithRedirect, signOut, signUp } from './auth.js'
import './App.css'

const steps = [
  { icon: Package, number: '01', title: 'Centres list supplies', body: 'Local donation centres create bundles of blankets, jackets and other winter essentials.' },
  { icon: Users, number: '02', title: 'Volunteers step in', body: 'People nearby browse available bundles and claim one to deliver.' },
  { icon: Heart, number: '03', title: 'Warmth reaches home', body: 'Every handoff brings practical support to someone facing the cold.' },
]

function Brand() {
  return <a className="brand" href="#home" aria-label="WinterRelief home"><span className="brand-mark"><Snowflake size={22} strokeWidth={1.8} /></span><span>Winter<span className="brand-light">Relief</span></span></a>
}

function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [route, setRoute] = useState(() => {
    const hashRoute = window.location.hash.replace(/^#\/?/, '')
    const oauthCallback = window.location.search.includes('code=') || window.location.search.includes('error=')
    const savedWorkspace = sessionStorage.getItem('winterrelief-workspace')
    if (!hashRoute && oauthCallback && savedWorkspace) return `login/${savedWorkspace}`
    return hashRoute || 'home'
  })
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [authMode, setAuthMode] = useState('signin')
  const [form, setForm] = useState({ email: '', password: '', name: '', code: '' })
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const dashboardRoutes = ['centre', 'create', 'all-bundles', 'volunteer', 'my-deliveries']
  const loginRoute = route.startsWith('login/')
  const routeWorkspace = route.startsWith('login/') ? route.split('/')[1] : null
  const savedWorkspace = sessionStorage.getItem('winterrelief-workspace')
  const workspace = ['centre', 'volunteer'].includes(routeWorkspace)
    ? routeWorkspace
    : ['centre', 'volunteer'].includes(savedWorkspace) ? savedWorkspace : 'centre'
  const protectedRoute = dashboardRoutes.includes(route)
  const isCentreRoute = ['centre', 'create', 'all-bundles'].includes(route)
  useEffect(() => {
    const oauthCallback = window.location.search.includes('code=') || window.location.search.includes('error=')
    if (!protectedRoute && !loginRoute && !oauthCallback) {
      setLoading(false)
      return
    }
    let mounted = true
    let restoring = false
    let callbackPending = window.location.search.includes('code=') || window.location.search.includes('error=')
    const isOAuthCallback = window.location.search.includes('code=')
    const restoreSession = async () => {
      if (!mounted || callbackPending || restoring) return
      restoring = true
      try {
        let current = await getAuthenticatedUser()
        const intended = sessionStorage.getItem('winterrelief-workspace')
        if (current && isOAuthCallback && intended === 'volunteer' && !current.role) {
          await enrollAsVolunteer()
          current = await getAuthenticatedUser(true)
        }
        if (mounted) {
          setUser(current)
          setError('')
          if (intended && !window.location.hash) window.location.hash = `#/login/${intended}`
        }
      }
      catch (err) { if (mounted) { setUser(null); setError(err.message || 'Could not complete sign-in.') } }
      finally { if (mounted) setLoading(false) }
    }
    const stopListening = Hub.listen('auth', ({ payload }) => {
      const { event, data } = payload
      if (event === 'signInWithRedirect') { callbackPending = true; setLoading(true); setError('') }
      if (event === 'signedIn') { callbackPending = false; restoreSession() }
      if (event === 'signInWithRedirect_failure') { callbackPending = false; setUser(null); setLoading(false); setError(data?.error?.message || data?.error?.toString() || 'Google sign-in failed. Please try again.') }
      if (event === 'signedOut' || event === 'tokenRefresh_failure') { callbackPending = false; setUser(null); setLoading(false); if (event === 'tokenRefresh_failure') setError('Your session expired. Please sign in again.') }
    })
    restoreSession()
    return () => { mounted = false; stopListening() }
  }, [route, loginRoute, protectedRoute])
  const closeMenu = () => setMenuOpen(false)
  useEffect(() => {
    if (loginRoute) sessionStorage.setItem('winterrelief-workspace', workspace)
    if (protectedRoute && !user && !loading) window.location.hash = `#/login/${isCentreRoute ? 'centre' : 'volunteer'}`
  }, [route, loginRoute, workspace, protectedRoute, user, loading, isCentreRoute])
  useEffect(() => {
    if (!loginRoute || !user) return
    sessionStorage.removeItem('winterrelief-workspace')
    if (user.role && user.role === workspace) window.location.hash = user.role === 'centre' ? '#/centre' : '#/volunteer'
  }, [loginRoute, user, workspace])

  useEffect(() => {
    const handleRoute = () => {
      const nextRoute = window.location.hash.replace(/^#\/?/, '') || 'home'
      if (nextRoute.startsWith('login/') || dashboardRoutes.includes(nextRoute)) setLoading(true)
      setRoute(nextRoute)
    }
    window.addEventListener('hashchange', handleRoute)
    return () => window.removeEventListener('hashchange', handleRoute)
  }, [])

  const update = e => setForm({ ...form, [e.target.name]: e.target.value })
  const submit = async e => { e.preventDefault(); setError(''); try { if (confirming) { await confirmSignUp({ username: form.email, confirmationCode: form.code }); setConfirming(false); setAuthMode('signin'); setError('Email confirmed. Sign in to continue.'); return } if (authMode === 'signup') { const result = await signUp({ username: form.email, password: form.password, options: { userAttributes: { email: form.email, name: form.name } } }); if (result.nextStep.signUpStep === 'CONFIRM_SIGN_UP') setConfirming(true); return } const result = await signIn({ username: form.email, password: form.password }); if (result.isSignedIn) setUser(await getAuthenticatedUser()); else setError('Additional sign-in step required. Check your email and try again.') } catch (err) { setError(err.message || 'Authentication failed.') } }
  const logout = async () => { sessionStorage.removeItem('winterrelief-workspace'); await signOut(); setUser(null); setError(''); window.location.hash = '#home' }
  if ((loading && (protectedRoute || loginRoute)) || (loginRoute && window.location.search.includes('code='))) return <div className="auth-page">Checking your session…</div>
  if (loginRoute && !user) return <div className="auth-page"><div className="auth-card"><Brand/><h1>{confirming ? 'Confirm your email' : authMode === 'signup' ? 'Create your account' : 'Welcome back'}</h1><p>Sign in to your {workspace} workspace.</p>{error && <div className="auth-error" role="alert">{error}</div>}<form onSubmit={submit}>{authMode === 'signup' && !confirming && <input name="name" placeholder="Full name" value={form.name} onChange={update} required/>}{confirming ? <input name="code" placeholder="Email confirmation code" value={form.code} onChange={update} required/> : <><input name="email" type="email" placeholder="Email address" value={form.email} onChange={update} required/><input name="password" type="password" placeholder="Password" value={form.password} onChange={update} required minLength="8"/></>}<button className="button" type="submit">{confirming ? 'Confirm email' : authMode === 'signup' ? 'Sign up' : 'Sign in'}</button></form>{!confirming && <><button className="button button-outline" onClick={() => { sessionStorage.setItem('winterrelief-workspace', workspace); signInWithRedirect({ provider: 'Google' }) }}>Continue with Google</button><button className="auth-switch" onClick={() => setAuthMode(authMode === 'signup' ? 'signin' : 'signup')}>{authMode === 'signup' ? 'Already registered? Sign in' : 'Create an account'}</button></>}<a href="#home">Back to homepage</a></div></div>
  if (protectedRoute && user && user.role !== (isCentreRoute ? 'centre' : 'volunteer')) return <div className="auth-page"><div className="auth-card"><Brand/><h1>Access Denied</h1><p>You attempted to access the {isCentreRoute ? 'centre' : 'volunteer'} workspace. Your account role is {user.role || 'unassigned'}{user.role ? '.' : '. An administrator must approve your account and assign an application group.'}</p><button className="button" onClick={logout}>Sign out / use another account</button><a href="#home">Back to homepage</a></div></div>
  if (protectedRoute && !user) return null
  if (loginRoute && user) {
    if (!user.role) return <div className="auth-page"><div className="auth-card"><Brand/><h1>Administrator approval required</h1><p>Your account has no WinterRelief application group. An administrator must assign the appropriate Cognito group before you can access a workspace.</p><button className="button" onClick={logout}>Sign out / use another account</button><a href="#home">Back to homepage</a></div></div>
    if (user.role !== workspace) return <div className="auth-page"><div className="auth-card"><Brand/><h1>Access Denied</h1><p>You attempted to access the {workspace} workspace. Your account role is {user.role}.</p><button className="button" onClick={logout}>Sign out / use another account</button><a href="#home">Back to homepage</a></div></div>
    return <div className="auth-page">Opening your workspace…</div>
  }
  if (protectedRoute) return <><DashboardApp route={route} user={user} onSignOut={logout} /></>

  return (
    <>
      <header className="site-header">
        <div className="nav-wrap">
          <Brand />
          <button className="menu-toggle" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
          <nav className={menuOpen ? 'main-nav open' : 'main-nav'} aria-label="Main navigation">
            <a href="#home" onClick={closeMenu}>Home</a><a href="#how-it-works" onClick={closeMenu}>How it works</a><a href="#about" onClick={closeMenu}>About</a>
            <a className="login-link" href="#/login/centre" onClick={closeMenu}>Log in</a><a className="button button-small" href="#/login/centre" onClick={closeMenu}>Get started <ArrowUpRight size={15} /></a>
          </nav>
        </div>
      </header>

      <main>
        <section className="hero section-shell" id="home">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> A little warmth goes a long way</div>
            <h1>When winter comes,<br /><em>we come together.</em></h1>
            <p className="hero-intro">WinterRelief brings donation centres and local volunteers together to get warm essentials to the people who need them most.</p>
            <div className="hero-actions"><a className="button" href="#/login/centre" onClick={() => sessionStorage.setItem('winterrelief-workspace', 'centre')}>Donate supplies <ArrowRight size={17} /></a><a className="button button-outline" href="#/login/volunteer" onClick={() => sessionStorage.setItem('winterrelief-workspace', 'volunteer')}>Become a volunteer <ArrowRight size={17} /></a></div>
            <div className="hero-note"><span className="hero-community-icon" aria-hidden="true"><Heart size={16} /></span><span>Neighbors helping neighbors, one delivery at a time.</span></div>
          </div>
          <div className="hero-art" aria-label="Illustration of winter supplies ready for delivery" role="img">
            <div className="art-sun" /><div className="art-snow art-snow-one" /><div className="art-snow art-snow-two" />
            <div className="art-hill hill-back" /><div className="art-hill hill-front" />
            <div className="art-label"><span className="label-icon"><Heart size={16} /></span><span><b>A little care,</b><small>right when it matters</small></span></div>
            <div className="supply-box"><div className="box-flap flap-left" /><div className="box-flap flap-right" /><div className="box-front"><span className="box-stamp"><Snowflake size={22} /></span></div><div className="blanket blanket-one" /><div className="blanket blanket-two" /></div>
            <div className="scarf"><span /><span /><span /><span /></div>
            <div className="art-delivery"><span className="delivery-icon"><MapPin size={17} /></span><span><b>Ready for a warm journey</b><small>Local support, made simple</small></span><ArrowUpRight className="delivery-arrow" size={17} /></div>
            <span className="floating-snow snow-a">✳</span><span className="floating-snow snow-b">✳</span>
          </div>
          <a className="scroll-cue" href="#how-it-works"><ArrowDownRight size={16} /> Scroll to explore</a>
        </section>

        <section className="stats-band community-band" aria-label="Our community"><div className="stats-inner"><div className="community-mark"><Heart size={20} /></div><div><h2>Neighbors make winter warmer.</h2><p>WinterRelief connects local donation centres with volunteers, turning shared supplies into timely community support.</p></div><a href="#how-it-works" className="text-link">See how it works <ArrowRight size={16} /></a></div></section>

        <section className="how-section section-shell" id="how-it-works">
          <div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> A simple way to show up</div><h2>Good things happen<br />when we <em>work together.</em></h2></div><p>From a donation shelf to a doorstep, every step brings a little more warmth into someone’s winter.</p></div>
          <div className="steps-grid">{steps.map(({ icon: Icon, number, title, body }) => <article className="step-card" key={number}><div className="step-top"><span className="step-icon"><Icon size={21} /></span><span className="step-number">{number}</span></div><h3>{title}</h3><p>{body}</p></article>)}</div>
        </section>

        <section className="roles-section" id="get-involved"><div className="roles-inner section-shell"><div className="section-heading roles-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> Find your way to help</div><h2>There’s a place for<br /><em>everyone here.</em></h2></div><p>Whether you have supplies to share or time to give, small acts of care can make the cold feel a little less heavy.</p></div>
          <div className="role-grid">
            <article className="role-card centre-card" id="donation-centres"><div className="role-icon"><Box size={22} /></div><span className="role-kicker">For donation centres</span><h3>Make every<br />donation go further.</h3><p>Create and manage bundles of winter essentials. Make it easy for a nearby volunteer to carry your generosity the last mile.</p><a href="#/login/centre" className="text-link" onClick={() => sessionStorage.setItem('winterrelief-workspace', 'centre')}>Explore centre tools <ArrowRight size={16} /></a><div className="role-art centre-art"><span className="mini-box"><Package size={28} /></span><span className="mini-check"><Check size={15} /></span></div></article>
            <article className="role-card volunteer-card" id="volunteers"><div className="role-icon"><Truck size={22} /></div><span className="role-kicker">For volunteers</span><h3>Be the reason<br />someone feels warmer.</h3><p>Browse nearby bundles, claim a delivery and help winter supplies find their way to a neighbor in need.</p><a href="#/login/volunteer" className="text-link" onClick={() => sessionStorage.setItem('winterrelief-workspace', 'volunteer')}>Explore volunteering <ArrowRight size={16} /></a><div className="role-art volunteer-art"><span className="route-line"/><span className="route-pin pin-one"><MapPin size={17} /></span><span className="route-pin pin-two"><Heart size={15} /></span></div></article>
          </div>
        </div></section>

        <section className="why-section section-shell" id="about"><div className="why-visual"><div className="why-circle"><span className="why-snow"><Snowflake size={40} /></span><span className="why-heart"><Heart size={30} fill="currentColor" /></span></div><span className="why-caption">Made for the moments<br />that matter most.</span></div><div className="why-copy"><div className="eyebrow"><span className="eyebrow-line" /> Why WinterRelief?</div><h2>Warmth is something<br />we can <em>share.</em></h2><p className="why-lead">When the temperature drops, the distance between having enough and going without can feel enormous.</p><p>We make it easier for communities to close that distance. By connecting local donation centres with caring volunteers, WinterRelief helps good intentions become real, timely support.</p><div className="mission-note"><Leaf size={19} /><span><b>Our mission</b><small>Make winter safer and warmer, one local connection at a time.</small></span></div></div></section>
      </main>

      <footer className="site-footer" id="contact"><div className="footer-main section-shell"><div className="footer-brand-col"><Brand /><p>A little warmth goes a long way.<br />Let’s make sure it gets there.</p></div><div className="footer-links"><div><b>Explore</b><a href="#how-it-works">How it works</a><a href="#about">Our mission</a><a href="#get-involved">Get involved</a></div><div><b>Get in touch</b><a href="mailto:hello@winterrelief.org">hello@winterrelief.org</a><a href="#contact">Community support</a><a href="#contact">Partnerships</a></div></div><a className="back-top" href="#home" aria-label="Back to top"><ArrowUpRight size={20} /></a></div><div className="footer-bottom section-shell"><span>© 2026 WinterRelief. Made with care.</span><span>Demo experience · No real deliveries are arranged</span><span>Built for warmer winters <Snowflake size={14} /></span></div></footer>
    </>
  )
}

export default App




