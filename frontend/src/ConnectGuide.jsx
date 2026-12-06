import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'

// A looping, video-like walkthrough of connecting the glasses to Wi-Fi from a phone.
// Matches the firmware: the glasses open "MemoLens-Setup", the page lives at 192.168.4.1.

const AP_NAME = 'MemoLens-Setup'
const AP_PASSWORD = 'memolens123'
const STEP_SECONDS = 4.5

const STEPS = [
  { title: 'Turn on the glasses', text: 'Switch them on. To change the Wi-Fi later, hold the BOOT button for 3 seconds.' },
  { title: `Join “${AP_NAME}”`, text: `On your phone open Wi-Fi settings and join ${AP_NAME}. Password: ${AP_PASSWORD}` },
  { title: 'The setup page opens', text: 'It opens by itself. If not, open 192.168.4.1 in the phone’s browser. Tap “Stay connected” if asked.' },
  { title: 'Pick a 2.4 GHz network', text: 'Your home router or a phone hotspot. 5 GHz networks do not work.' },
  { title: 'Type the password and save', text: 'Tap “Save and connect”. The glasses restart and join that Wi-Fi.' },
  { title: 'Back to the dashboard', text: 'Put your phone back on the internet. “Glasses online” appears within a minute.' },
]

const clamp = (v) => Math.min(1, Math.max(0, v))
const seg = (t, a, b) => clamp((t - a) / (b - a))

function useLoop(ref, still) {
  const [t, setT] = useState(still ? STEP_SECONDS * 5 + 3 : 0)
  const [playing, setPlaying] = useState(!still)
  const [visible, setVisible] = useState(false)
  const time = useRef(0)
  const total = STEP_SECONDS * STEPS.length

  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) { setVisible(true); return undefined }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.2 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])

  useEffect(() => {
    if (still || !playing || !visible) return undefined
    let frame = 0
    let last = performance.now()
    const tick = (now) => {
      time.current = (time.current + Math.min(0.5, (now - last) / 1000)) % total
      last = now
      setT(time.current)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [still, playing, visible, total])

  const jump = (step) => { time.current = step * STEP_SECONDS + 0.01; setT(time.current) }
  return { t, playing, setPlaying, jump }
}

function Tap({ x, y, at, local }) {
  const k = seg(local, at, at + 0.6)
  if (k <= 0 || k >= 1) return null
  return <circle cx={x} cy={y} r={6 + k * 18} fill="#0d5c4e" opacity={0.35 * (1 - k)} />
}

function Row({ y, label, tag, good, on }) {
  return (
    <g>
      <rect x="560" y={y} width="196" height="34" rx="7" fill={on ? '#e3efea' : '#fff'} stroke={on ? '#0d5c4e' : '#d6dbd4'} strokeWidth="1.5" />
      <text x="572" y={y + 22} fontSize="12.5" fontWeight="700" fill="#17211e">{label}</text>
      {tag && (
        <g>
          <rect x="690" y={y + 9} width="58" height="17" rx="8.5" fill={good ? '#d7efe2' : '#fde2e2'} />
          <text x="719" y={y + 21.5} fontSize="10" fontWeight="700" textAnchor="middle" fill={good ? '#0d5c4e' : '#9b1c1c'}>{tag}</text>
        </g>
      )}
    </g>
  )
}

function PhoneScreen({ step, local }) {
  if (step === 0) {
    return (
      <g>
        <text x="658" y="150" fontSize="34" fontWeight="700" textAnchor="middle" fill="#17211e">9:41</text>
        <text x="658" y="174" fontSize="12" textAnchor="middle" fill="#47544f">Waiting for the glasses…</text>
        <g opacity={seg(local, 2, 2.6)}>
          <rect x="566" y="230" width="184" height="62" rx="12" fill="#fff" stroke="#d6dbd4" />
          <text x="580" y="255" fontSize="11" fill="#47544f">Wi-Fi</text>
          <text x="580" y="276" fontSize="13" fontWeight="700" fill="#17211e">New network found</text>
        </g>
      </g>
    )
  }
  if (step === 1) {
    const typed = Math.floor(seg(local, 2.2, 3.6) * AP_PASSWORD.length)
    return (
      <g>
        <text x="566" y="112" fontSize="15" fontWeight="700" fill="#17211e">Wi-Fi</text>
        <Row y={128} label={AP_NAME} on={local > 1} />
        <Row y={168} label="Home WiFi" />
        <Row y={208} label="Home WiFi_5G" />
        <Tap x={640} y={145} at={0.6} local={local} />
        <g opacity={seg(local, 1.4, 1.8)}>
          <rect x="560" y="262" width="196" height="92" rx="10" fill="#fff" stroke="#0d5c4e" strokeWidth="1.5" />
          <text x="572" y="284" fontSize="11" fill="#47544f">Password for {AP_NAME}</text>
          <rect x="572" y="292" width="172" height="26" rx="5" fill="#f6f4ee" stroke="#17211e" />
          <text x="580" y="310" fontSize="12.5" fontWeight="700" fill="#17211e">{AP_PASSWORD.slice(0, typed)}</text>
          <rect x="680" y="326" width="64" height="20" rx="5" fill="#0d5c4e" />
          <text x="712" y="340" fontSize="10.5" fontWeight="700" textAnchor="middle" fill="#fff">Join</text>
        </g>
      </g>
    )
  }
  const browser = (
    <g>
      <rect x="558" y="96" width="200" height="24" rx="6" fill="#eef1ec" />
      <text x="658" y="112" fontSize="11" textAnchor="middle" fill="#47544f">192.168.4.1</text>
      <text x="566" y="140" fontSize="11" fontWeight="700" fill="#0d5c4e">○○ Memo Lens</text>
    </g>
  )
  if (step === 2) {
    return (
      <g>
        {browser}
        <g opacity={seg(local, 0.5, 1.2)}>
          <text x="566" y="166" fontSize="14" fontWeight="700" fill="#17211e">Connect the glasses</text>
          <text x="566" y="184" fontSize="14" fontWeight="700" fill="#17211e">to Wi-Fi</text>
          <text x="566" y="204" fontSize="10.5" fill="#47544f">Pick your home Wi-Fi and type</text>
          <text x="566" y="218" fontSize="10.5" fill="#47544f">its password.</text>
        </g>
        <g opacity={seg(local, 1.4, 2)}>
          <Row y={232} label="Home WiFi" />
          <Row y={272} label="Ali’s phone" />
          <Row y={312} label="Home WiFi_5G" />
        </g>
      </g>
    )
  }
  if (step === 3) {
    const pick = local > 2.4
    return (
      <g>
        {browser}
        <text x="566" y="164" fontSize="13" fontWeight="700" fill="#17211e">Pick a network</text>
        <Row y={176} label="Home WiFi" tag="2.4 GHz ✓" good on={pick} />
        <Row y={216} label="Ali’s phone" tag="hotspot ✓" good />
        <g opacity={0.55 + 0.45 * seg(local, 0.6, 1)}>
          <Row y={256} label="Home WiFi_5G" tag="5 GHz ✗" />
        </g>
        <Tap x={620} y={193} at={1.9} local={local} />
        <text x="566" y="318" fontSize="10.5" fill="#9b1c1c" opacity={seg(local, 0.8, 1.2)}>5 GHz networks are not supported</text>
      </g>
    )
  }
  if (step === 4) {
    const dots = Math.floor(seg(local, 0.5, 2) * 10)
    const saved = local > 2.9
    return (
      <g>
        {browser}
        {!saved ? (
          <g>
            <text x="566" y="166" fontSize="11" fontWeight="700" fill="#17211e">Wi-Fi name</text>
            <rect x="566" y="174" width="184" height="30" rx="6" fill="#fff" stroke="#17211e" strokeWidth="1.5" />
            <text x="576" y="194" fontSize="12.5" fill="#17211e">Home WiFi</text>
            <text x="566" y="226" fontSize="11" fontWeight="700" fill="#17211e">Password</text>
            <rect x="566" y="234" width="184" height="30" rx="6" fill="#fff" stroke="#17211e" strokeWidth="1.5" />
            <text x="576" y="255" fontSize="14" fill="#17211e">{'•'.repeat(dots)}</text>
            <rect x="566" y="282" width="184" height="34" rx="7" fill="#0d5c4e" opacity={local > 2.3 && local < 2.7 ? 0.75 : 1} />
            <text x="658" y="304" fontSize="12" fontWeight="700" textAnchor="middle" fill="#fff">Save and connect</text>
            <Tap x={658} y={299} at={2.3} local={local} />
          </g>
        ) : (
          <g>
            <circle cx="658" cy="200" r="26" fill="#d7efe2" />
            <path d="M646 200l8 8 16-18" fill="none" stroke="#0d5c4e" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            <text x="658" y="252" fontSize="15" fontWeight="700" textAnchor="middle" fill="#17211e">Saved</text>
            <text x="658" y="272" fontSize="10.5" textAnchor="middle" fill="#47544f">The glasses are restarting</text>
            <text x="658" y="287" fontSize="10.5" textAnchor="middle" fill="#47544f">and joining “Home WiFi”.</text>
          </g>
        )}
      </g>
    )
  }
  // step 5: the dashboard
  const on = local > 2.2
  return (
    <g>
      <rect x="558" y="96" width="200" height="24" rx="6" fill="#eef1ec" />
      <text x="658" y="112" fontSize="11" textAnchor="middle" fill="#47544f">memo-lens.vercel.app</text>
      <rect x="566" y="134" width="184" height="30" rx="15" fill={on ? '#0d5c4e' : '#9b1c1c'} />
      <text x="658" y="154" fontSize="12" fontWeight="700" textAnchor="middle" fill="#fff">{on ? '● Glasses online' : '○ Glasses offline'}</text>
      <g opacity={seg(local, 2.6, 3.2)}>
        <text x="566" y="190" fontSize="10.5" fill="#47544f">Last photo: just now</text>
        <rect x="566" y="200" width="184" height="104" rx="8" fill="#e6ece7" />
        <rect x="574" y="278" width="168" height="8" rx="2" fill="#9a7552" />
        <rect x="640" y="268" width="34" height="9" rx="2" fill="#17211e" />
        <rect x="634" y="262" width="46" height="21" rx="3" fill="none" stroke="#e09b12" strokeWidth="2.5" />
        <text x="566" y="324" fontSize="12" fontWeight="700" fill="#17211e">phone on table</text>
      </g>
    </g>
  )
}

function Scene({ step, local }) {
  const press = step === 0 && local > 0.6 && local < 1.6
  const led = step === 0 ? (local > 1.6 && Math.floor(local * 4) % 2 === 0) : step >= 4
  const waves = step === 5 && local > 0.4
  const toPhone = (step === 1 || step === 2) && local > 0.2
  return (
    <svg viewBox="0 0 800 460" className="connect-svg" role="img"
      aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step].title}`}>
      {/* glasses */}
      <g transform="translate(40 150)">
        <g fill="#bcd8e2" fillOpacity=".35">
          <rect x="40" y="40" width="130" height="90" rx="30" />
          <rect x="210" y="40" width="130" height="90" rx="30" />
        </g>
        <g fill="none" stroke="#17211e" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="40" y="40" width="130" height="90" rx="30" />
          <rect x="210" y="40" width="130" height="90" rx="30" />
          <path d="M170 68q20-18 40 0" />
          <path d="M40 60L0 54M340 60l44-6" />
        </g>
        {/* board with LED and button on the right arm */}
        <rect x="330" y="18" width="80" height="28" rx="5" fill="#155e4c" />
        <circle cx="398" cy="25" r={led ? 9 : 0} fill="#ffb000" opacity=".35" />
        <circle cx="398" cy="25" r="4" fill={led ? '#ffb000' : '#3a4a45'} />
        <rect x="346" y="25" width="16" height="14" rx="3" fill={press ? '#e09b12' : '#c9ced3'} stroke="#17211e" strokeWidth="1.5" />
        <text x="354" y="62" fontSize="11" fontWeight="700" textAnchor="middle" fill="#47544f">BOOT</text>
        {press && <circle cx="354" cy="32" r={12 + (local - 0.6) * 18} fill="none" stroke="#e09b12" strokeWidth="3" opacity={1.6 - local} />}
        {(step === 0 && local > 1.6) || toPhone ? (
          <text x="190" y="175" fontSize="14" fontWeight="700" textAnchor="middle" fill="#0d5c4e">Wi-Fi: {AP_NAME}</text>
        ) : null}
      </g>

      {/* signal from the glasses to the phone during setup */}
      {(toPhone || (step === 0 && local > 2)) && [0, 1, 2].map((i) => (
        <path key={i} d={`M${452 + i * 18} ${200 - i * 10}q12 28 0 56`} fill="none" stroke="#0d5c4e" strokeWidth="4"
          strokeLinecap="round" opacity={0.25 + 0.75 * ((Math.floor(local * 3) + i) % 3 === 0 ? 1 : 0.3)} />
      ))}

      {/* router and cloud once the glasses are on the home Wi-Fi */}
      <g opacity={waves ? 1 : 0}>
        <g transform="translate(200 40)">
          <rect x="0" y="34" width="86" height="30" rx="6" fill="#fff" stroke="#17211e" strokeWidth="3" />
          <path d="M18 34l-8-26M68 34l8-26" stroke="#17211e" strokeWidth="3" strokeLinecap="round" />
          <circle cx="24" cy="49" r="3" fill="#2e9e5b" />
          <circle cx="36" cy="49" r="3" fill="#2e9e5b" />
          <text x="43" y="84" fontSize="12" fontWeight="700" textAnchor="middle" fill="#47544f">Home WiFi</text>
        </g>
        <path d="M330 150C310 130 290 125 280 112" fill="none" stroke="#0d5c4e" strokeWidth="3" strokeDasharray="6 6"
          strokeDashoffset={-local * 30} />
        <path d="M330 70h120" fill="none" stroke="#0d5c4e" strokeWidth="3" strokeDasharray="6 6" strokeDashoffset={-local * 30} />
        <path d="M460 78a18 18 0 0 1 34-8a15 15 0 0 1 26 13a12 12 0 0 1-6 23h-52a15 15 0 0 1-2-28z" fill="#fff" stroke="#0d5c4e" strokeWidth="3" />
        <text x="492" y="126" fontSize="11" fontWeight="700" textAnchor="middle" fill="#0d5c4e">server</text>
      </g>

      {/* phone */}
      <rect x="544" y="60" width="228" height="380" rx="30" fill="#17211e" />
      <rect x="552" y="68" width="212" height="364" rx="24" fill="#f6f4ee" />
      <rect x="628" y="76" width="60" height="8" rx="4" fill="#17211e" />
      <PhoneScreen step={step} local={local} />
    </svg>
  )
}

export default function ConnectGuide() {
  const ref = useRef(null)
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const { t, playing, setPlaying, jump } = useLoop(ref, still)
  const step = Math.min(STEPS.length - 1, Math.floor(t / STEP_SECONDS))
  const local = t - step * STEP_SECONDS

  return (
    <div className="connect" ref={ref}>
      <div className="connect-grid">
        <ol className="connect-steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className={i === step ? 'on' : ''} aria-current={i === step ? 'step' : undefined}>
              <button type="button" onClick={() => jump(i)}>
                <span className="connect-num">{i + 1}</span>
                <span><b>{s.title}</b><span className="connect-text">{s.text}</span></span>
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="connect-stage" onClick={() => setPlaying(!playing)} disabled={still}
          aria-label={playing ? 'Pause the setup video' : 'Play the setup video'}>
          <Scene step={step} local={local} />
          {!still && (
            <span className={playing ? 'story-state' : 'story-state shown'} aria-hidden="true">
              {playing ? <Pause size={24} /> : <Play size={24} />}
            </span>
          )}
        </button>
      </div>

      <div className="connect-tips">
        <div>
          <h3>Using a phone hotspot?</h3>
          <p>
            The phone that shares the hotspot usually cannot join {AP_NAME} at the same time. Set up from another
            phone or laptop, or type the hotspot’s name and password on the setup page, save, then turn the hotspot
            on within a minute.
          </p>
          <p>Make it 2.4 GHz: on iPhone turn on <b>Maximize Compatibility</b>; on Android choose the <b>2.4 GHz</b> band.</p>
        </div>
        <div>
          <h3>Using a router?</h3>
          <p>
            Many routers show two names, for example “Home WiFi” and “Home WiFi_5G”. Pick the one without 5G.
            The glasses remember it, even after the battery runs out.
          </p>
        </div>
      </div>
    </div>
  )
}
