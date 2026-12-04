import { useEffect, useState } from 'react'
import { ArrowRight, Menu, X } from 'lucide-react'
import Brand from './Brand.jsx'

const LINKS = [
  ['how', 'How it works'],
  ['finds', 'What it finds'],
  ['privacy', 'Privacy'],
]

// Sticky top bar for the public page: links to each section, the one in view underlined.
export default function Nav({ loggedIn }) {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [current, setCurrent] = useState('')

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return undefined
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) setCurrent(e.target.id) })
    }, { rootMargin: '-45% 0px -50% 0px' })
    const hero = document.querySelector('.hero')
    if (hero) { hero.id = hero.id || 'top'; io.observe(hero) }
    LINKS.forEach(([id]) => { const el = document.getElementById(id); if (el) io.observe(el) })
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className={`nav${scrolled ? ' scrolled' : ''}${open ? ' open' : ''}`}>
      <div className="nav-inner">
        <Brand />
        <nav aria-label="Main" id="main-nav">
          <ul className="nav-links">
            {LINKS.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} aria-current={current === id ? 'location' : undefined} onClick={() => setOpen(false)}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
          <div className="nav-actions">
            {loggedIn
              ? <a className="button small" href="/app">Dashboard <ArrowRight size={18} aria-hidden="true" /></a>
              : <a className="button small" href="/login">Log in</a>}
          </div>
        </nav>
        <button type="button" className="nav-toggle" aria-expanded={open} aria-controls="main-nav"
          aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
          {open ? <X size={24} aria-hidden="true" /> : <Menu size={24} aria-hidden="true" />}
        </button>
      </div>
    </header>
  )
}
