import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Search } from 'lucide-react'

// A short looping "screen recording" of the dashboard, drawn with HTML so it stays sharp.
// Two searches play one after the other: phone, then keys.

const LOOP = 16 // seconds for both searches
const HALF = LOOP / 2
const clamp = (v) => Math.min(1, Math.max(0, v))
const seg = (t, a, b) => clamp((t - a) / (b - a))

const SEARCHES = [
  { q: 'phone', answer: 'Phone on table', when: 'at 1:00 PM', ago: '4 minutes ago', box: [52, 66, 18, 9] },
  { q: 'keys', answer: 'Keys on table', when: 'at 12:40 PM', ago: '24 minutes ago', box: [20, 65, 13, 9] },
]

const RECENT = [
  ['phone', 'on table', '4 min ago'],
  ['cup', 'on table', '4 min ago'],
  ['keys', 'on table', '24 min ago'],
  ['wallet', 'on sofa', '1 hour ago'],
]

function useLoop(ref, still) {
  const [t, setT] = useState(still ? 6 : 0)
  const [playing, setPlaying] = useState(!still)
  const [visible, setVisible] = useState(false)
  const time = useRef(0)

  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) { setVisible(true); return undefined }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])

  useEffect(() => {
    if (still || !playing || !visible) return undefined
    let frame = 0
    let last = performance.now()
    const tick = (now) => {
      time.current = (time.current + Math.min(0.5, (now - last) / 1000)) % LOOP
      last = now
      setT(time.current)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [still, playing, visible])

  return { t, playing, setPlaying }
}

function Room({ box, draw }) {
  const [x, y, w, h] = box
  return (
    <svg viewBox="12 40 80 60" className="demo-photo" preserveAspectRatio="xMidYMid slice">
      <rect x="0" y="0" width="100" height="100" fill="#e6ece7" />
      <rect x="0" y="0" width="100" height="62" fill="#f0f3ef" />
      <rect x="38" y="44" width="16" height="12" rx="1" fill="#d6dfd9" stroke="#b9c4bd" strokeWidth=".8" />
      <rect x="4" y="71" width="92" height="4" rx="1" fill="#9a7552" />
      <rect x="17" y="75" width="3" height="25" fill="#7d5d40" />
      <rect x="82" y="75" width="3" height="25" fill="#7d5d40" />
      {/* things on the table */}
      <rect x="54" y="68" width="14" height="3.4" rx=".8" fill="#17211e" />
      <circle cx="24" cy="69" r="2.2" fill="none" stroke="#7a6a3a" strokeWidth="1" />
      <path d="M26 69h5M29 69v1.6M30.6 69v1.2" fill="none" stroke="#7a6a3a" strokeWidth="1" />
      <path d="M76 59h8v12h-8z M84 61.5q4 1 0 6" fill="#fff" stroke="#5b6b66" strokeWidth=".8" />
      <rect x={x} y={y} width={w} height={h} rx="1" fill="none" stroke="#e09b12" strokeWidth="1.2"
        pathLength="1" strokeDasharray="1" strokeDashoffset={1 - draw} />
    </svg>
  )
}

export default function DashboardDemo() {
  const ref = useRef(null)
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const { t, playing, setPlaying } = useLoop(ref, still)

  const which = t < HALF ? 0 : 1
  const s = SEARCHES[which]
  const local = t % HALF
  const typed = s.q.slice(0, Math.floor(seg(local, 0.6, 1.6) * s.q.length + 0.001))
  const pressed = local > 1.9 && local < 2.2
  const show = seg(local, 2.3, 2.7) * (1 - seg(local, 7.3, 7.8))
  const draw = seg(local, 2.9, 3.6)
  const caret = local < 2.2 && Math.floor(local * 2.5) % 2 === 0
  const highlight = RECENT.findIndex(([item]) => item === s.q)

  return (
    <section id="dashboard" className="demo" ref={ref} aria-labelledby="demo-title">
      <div className="section-intro">
        <p className="eyebrow">The dashboard</p>
        <h2 id="demo-title">Type what is missing. See where it was.</h2>
        <p>The caregiver searches on a phone or laptop and gets a plain answer, the time, and the photo it came from.</p>
      </div>

      <button type="button" className="demo-stage" onClick={() => setPlaying(!playing)} disabled={still}
        aria-label={playing ? 'Pause the dashboard demo' : 'Play the dashboard demo'}>
        <div className="demo-window" aria-hidden="true">
          <div className="demo-chrome">
            <span /><span /><span />
            <div className="demo-url">glasses-kohl.vercel.app/app</div>
          </div>
          <div className="demo-body">
            <div className="demo-status">
              <span className="demo-badge">● Glasses online</span>
              <span>Last photo: <b>1 minute ago</b></span>
              <span>Battery: <b>82%</b></span>
            </div>

            <div className="demo-label">What are you looking for?</div>
            <div className="demo-search">
              <div className="demo-input">
                {typed || <span className="demo-placeholder">phone, keys, wallet…</span>}
                <i className="demo-caret" style={{ opacity: caret ? 1 : 0 }} />
              </div>
              <div className={pressed ? 'demo-btn pressed' : 'demo-btn'}><Search size={16} /> Search</div>
            </div>

            <div className="demo-result" style={{ opacity: show, transform: `translateY(${(1 - show) * 10}px)` }}>
              <div>
                <p className="demo-answer">{s.answer}<br />{s.when}</p>
                <p className="demo-ago">{s.ago}</p>
              </div>
              <figure>
                <Room box={s.box} draw={draw} />
                <figcaption>Latest photo with the {s.q}</figcaption>
              </figure>
            </div>

            <div className="demo-label small">Recently seen</div>
            <ul className="demo-list">
              {RECENT.map(([item, where, ago], i) => (
                <li key={item} className={show > 0.5 && i === highlight ? 'on' : ''}>
                  <span><b>{item}</b> {where}</span><span>{ago}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {!still && (
          <span className={playing ? 'story-state' : 'story-state shown'} aria-hidden="true">
            {playing ? <Pause size={26} /> : <Play size={26} />}
          </span>
        )}
      </button>
      <p className="demo-note">Example data. The real dashboard shows what your glasses have seen.</p>
    </section>
  )
}
