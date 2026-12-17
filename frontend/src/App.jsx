import { ArrowDownRight, ArrowRight, ArrowUpRight, Box, Check, Heart, Leaf, MapPin, Menu, Package, Snowflake, Truck, Users, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import DashboardApp from './components/DashboardApp.jsx'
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
  const [route, setRoute] = useState(window.location.hash.replace(/^#\/?/, '') || 'home')
  const closeMenu = () => setMenuOpen(false)

  useEffect(() => {
    const handleRoute = () => setRoute(window.location.hash.replace(/^#\/?/, '') || 'home')
    window.addEventListener('hashchange', handleRoute)
    return () => window.removeEventListener('hashchange', handleRoute)
  }, [])

  if (route !== 'home') return <DashboardApp route={route} />

  return (
    <>
      <header className="site-header">
        <div className="nav-wrap">
          <Brand />
          <button className="menu-toggle" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
          <nav className={menuOpen ? 'main-nav open' : 'main-nav'} aria-label="Main navigation">
            <a href="#home" onClick={closeMenu}>Home</a><a href="#how-it-works" onClick={closeMenu}>How it works</a><a href="#about" onClick={closeMenu}>About</a>
            <a className="login-link" href="#/roles" onClick={closeMenu}>Log in</a><a className="button button-small" href="#/roles" onClick={closeMenu}>Get started <ArrowUpRight size={15} /></a>
          </nav>
        </div>
      </header>

      <main>
        <section className="hero section-shell" id="home">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> A little warmth goes a long way</div>
            <h1>When winter comes,<br /><em>we come together.</em></h1>
            <p className="hero-intro">WinterRelief brings donation centres and local volunteers together to get warm essentials to the people who need them most.</p>
            <div className="hero-actions"><a className="button" href="#/centre">Donate supplies <ArrowRight size={17} /></a><a className="button button-outline" href="#/volunteer">Become a volunteer <ArrowRight size={17} /></a></div>
            <div className="hero-note"><span className="avatar-stack"><i>J</i><i>M</i><i>A</i></span><span>Neighbors helping neighbors, one delivery at a time.</span></div>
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

        <section className="stats-band" aria-label="WinterRelief demo statistics"><div className="stats-inner"><div className="stats-intro"><span className="live-dot" /> Our community at a glance <small>Illustrative demo data</small></div><div className="stat"><strong>1,248</strong><span>Bundles listed</span></div><div className="stat"><strong>326</strong><span>Active volunteers</span></div><div className="stat"><strong>892</strong><span>Deliveries completed</span></div></div></section>

        <section className="how-section section-shell" id="how-it-works">
          <div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> A simple way to show up</div><h2>Good things happen<br />when we <em>work together.</em></h2></div><p>From a donation shelf to a doorstep, every step brings a little more warmth into someone’s winter.</p></div>
          <div className="steps-grid">{steps.map(({ icon: Icon, number, title, body }) => <article className="step-card" key={number}><div className="step-top"><span className="step-icon"><Icon size={21} /></span><span className="step-number">{number}</span></div><h3>{title}</h3><p>{body}</p></article>)}</div>
        </section>

        <section className="roles-section" id="get-involved"><div className="roles-inner section-shell"><div className="section-heading roles-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> Find your way to help</div><h2>There’s a place for<br /><em>everyone here.</em></h2></div><p>Whether you have supplies to share or time to give, small acts of care can make the cold feel a little less heavy.</p></div>
          <div className="role-grid">
            <article className="role-card centre-card" id="donation-centres"><div className="role-icon"><Box size={22} /></div><span className="role-kicker">For donation centres</span><h3>Make every<br />donation go further.</h3><p>Create and manage bundles of winter essentials. Make it easy for a nearby volunteer to carry your generosity the last mile.</p><a href="#/centre" className="text-link">Explore centre tools <ArrowRight size={16} /></a><div className="role-art centre-art"><span className="mini-box"><Package size={28} /></span><span className="mini-check"><Check size={15} /></span></div></article>
            <article className="role-card volunteer-card" id="volunteers"><div className="role-icon"><Truck size={22} /></div><span className="role-kicker">For volunteers</span><h3>Be the reason<br />someone feels warmer.</h3><p>Browse nearby bundles, claim a delivery and help winter supplies find their way to a neighbor in need.</p><a href="#/volunteer" className="text-link">Explore volunteering <ArrowRight size={16} /></a><div className="role-art volunteer-art"><span className="route-line"/><span className="route-pin pin-one"><MapPin size={17} /></span><span className="route-pin pin-two"><Heart size={15} /></span></div></article>
          </div>
        </div></section>

        <section className="why-section section-shell" id="about"><div className="why-visual"><div className="why-circle"><span className="why-snow"><Snowflake size={40} /></span><span className="why-heart"><Heart size={30} fill="currentColor" /></span></div><span className="why-caption">Made for the moments<br />that matter most.</span></div><div className="why-copy"><div className="eyebrow"><span className="eyebrow-line" /> Why WinterRelief?</div><h2>Warmth is something<br />we can <em>share.</em></h2><p className="why-lead">When the temperature drops, the distance between having enough and going without can feel enormous.</p><p>We make it easier for communities to close that distance. By connecting local donation centres with caring volunteers, WinterRelief helps good intentions become real, timely support.</p><div className="mission-note"><Leaf size={19} /><span><b>Our mission</b><small>Make winter safer and warmer, one local connection at a time.</small></span></div></div></section>
      </main>

      <footer className="site-footer" id="contact"><div className="footer-main section-shell"><div className="footer-brand-col"><Brand /><p>A little warmth goes a long way.<br />Let’s make sure it gets there.</p></div><div className="footer-links"><div><b>Explore</b><a href="#how-it-works">How it works</a><a href="#about">Our mission</a><a href="#get-involved">Get involved</a></div><div><b>Get in touch</b><a href="mailto:hello@winterrelief.org">hello@winterrelief.org</a><a href="#contact">Community support</a><a href="#contact">Partnerships</a></div></div><a className="back-top" href="#home" aria-label="Back to top"><ArrowUpRight size={20} /></a></div><div className="footer-bottom section-shell"><span>© 2026 WinterRelief. Made with care.</span><span>Demo experience · No real deliveries are arranged</span><span>Built for warmer winters <Snowflake size={14} /></span></div></footer>
    </>
  )
}

export default App
