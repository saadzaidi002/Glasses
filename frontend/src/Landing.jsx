import {
  BookOpen, Clock, Coffee, FileText, GlassWater, Glasses, Headphones, ImageOff, KeyRound, Keyboard,
  Laptop, Lock, Mouse, PenLine, Pill, PlugZap, ShoppingBag, Smartphone, Sun, Tv, Umbrella, Users, Wallet, Watch,
  Footprints,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { isLoggedIn } from './api.js'
import Brand from './Brand.jsx'
import DashboardDemo from './DashboardDemo.jsx'
import Glasses3D from './Glasses3D.jsx'
import Nav from './Nav.jsx'
import Story from './Story.jsx'


const FINDS = [
  ['phone', Smartphone], ['keys', KeyRound], ['wallet', Wallet], ['glasses', Glasses], ['medicine', Pill],
  ['remote control', Tv], ['bag', ShoppingBag], ['water bottle', GlassWater], ['cup', Coffee], ['book', BookOpen],
  ['laptop', Laptop], ['charger', PlugZap], ['watch', Watch], ['documents', FileText], ['headphones', Headphones],
  ['pen', PenLine], ['shoes', Footprints], ['umbrella', Umbrella], ['keyboard', Keyboard], ['mouse', Mouse],
]

const PRIVACY = [
  ['Gone after 48 hours', 'Notes of where things were are deleted automatically after two days.', Clock],
  ['Photos stay in memory', 'Only the last few are held so you can check the camera. Never saved to disk; a restart erases them.', ImageOff],
  ['Behind a password', 'Photos and notes are shown only after logging in.', Lock],
  ['Ask before wearing', 'The camera also sees other people. Use it only with the patient’s and caregiver’s consent.', Users],
]

export default function Landing() {
  const [loggedIn, setLoggedIn] = useState(false)
  useEffect(() => { isLoggedIn().then(setLoggedIn) }, [])

  return (
    <>
      <a className="skip" href="#content">Skip to content</a>
      <Nav loggedIn={loggedIn} />
      <main id="content">
        <section className="hero">
          <div>
            <p className="eyebrow hero-badge">Smart glasses for memory care</p>
            <h1>Never lose track of everyday things.</h1>
            <p className="lead">
              Memo Lens quietly notes where everyday items were last seen, so people living with memory loss,
              and those who care for them, spend less time searching and more time together.
            </p>
            <div className="actions">
              <a className="button" href="#how">See how it works</a>
            </div>
            <ul className="hero-points">
              <li>20 everyday items</li>
              <li>Answers in seconds</li>
              <li>Private by design</li>
            </ul>
          </div>
          <Glasses3D />
        </section>

        <Story />

        <DashboardDemo />

        <section id="finds" className="finds" aria-labelledby="finds-title">
          <div className="section-intro">
            <p className="eyebrow">What it recognises</p>
            <h2 id="finds-title">Twenty everyday things</h2>
            <p>The things people lose most often around the house. Tap any of them on the dashboard to see where it was last seen.</p>
          </div>
          <ul className="find-grid">
            {FINDS.map(([name, Icon]) => (
              <li key={name}>
                <span className="find-icon"><Icon size={26} strokeWidth={1.8} aria-hidden="true" /></span>
                {name}
              </li>
            ))}
          </ul>
          <p className="note">
            <Sun size={22} aria-hidden="true" />
            <span><strong>Works best with large things in good light.</strong> Small things such as keys are often missed.</span>
          </p>
        </section>
      </main>

      <section id="privacy" className="privacy" aria-labelledby="privacy-title">
        <div className="privacy-inner">
          <p className="eyebrow">Your privacy</p>
          <h2 id="privacy-title">Built to remember things, not people</h2>
          <ul className="privacy-grid">
            {PRIVACY.map(([title, text, Icon]) => (
              <li key={title}>
                <Icon size={30} strokeWidth={1.8} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="site-footer">
        <Brand />
        <p>© {new Date().getFullYear()} Memo Lens. All rights reserved.</p>
      </footer>
    </>
  )
}
