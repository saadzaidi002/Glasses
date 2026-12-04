import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'

const clamp = (v) => Math.min(1, Math.max(0, v))
const seg = (p, a, b) => clamp((p - a) / (b - a))
const ease = (t) => 1 - (1 - t) ** 3
const lerp = (a, b, t) => a + (b - a) * t
const draw = (t) => ({ strokeDasharray: 1, strokeDashoffset: 1 - t })

const STEPS = [
  { at: 0, title: 'It starts as ordinary glasses', text: 'A light frame the person already wears every day.' },
  { at: 0.17, title: 'A tiny computer', text: 'A thumb-sized XIAO ESP32-S3 board on the arm runs everything and talks over Wi-Fi.' },
  { at: 0.32, title: 'A small camera', text: 'Next to the hinge, looking where the wearer looks. It takes a photo every minute.' },
  { at: 0.47, title: 'A battery', text: 'A small LiPo cell on the other arm powers it on the go.' },
  { at: 0.62, title: 'The photo is sent', text: 'Over Wi-Fi to the server. Nothing is stored on the glasses.' },
  { at: 0.77, title: 'The computer finds things', text: 'It draws a box around each everyday object it knows and notes where it was and when.' },
]

const RIM = 'M240 190H330Q370 190 370 230V260Q370 300 330 300H240Q200 300 200 260V230Q200 190 240 190Z'

const DURATION = 16 // seconds for one full play
const HOLD = 3 // seconds the finished picture stays before it starts again

function usePlayback(ref, still) {
  const [p, setP] = useState(still ? 1 : 0)
  const [playing, setPlaying] = useState(!still)
  const [visible, setVisible] = useState(false)
  const time = useRef(0)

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
      time.current += Math.min(0.5, (now - last) / 1000) / DURATION
      last = now
      if (time.current >= 1 + HOLD / DURATION) time.current = 0
      setP(Math.min(1, time.current))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [still, playing, visible])

  const jump = (to) => { time.current = to; setP(to) }
  return { p, playing, setPlaying, jump }
}

function Found({ p, start, x, y, w, h, label }) {
  const t = seg(p, start, start + 0.03)
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="5" pathLength="1" fill="none" stroke="#e09b12" strokeWidth="4" style={draw(t)} />
      <g opacity={seg(p, start + 0.02, start + 0.035)}>
        <rect x={x - 2} y={y - 26} width={label.length * 9 + 16} height="24" rx="4" fill="#e09b12" />
        <text x={x + 6} y={y - 9} fontSize="16" fontWeight="700" fill="#17211e">{label}</text>
      </g>
    </g>
  )
}

function Scene({ p }) {
  const frame = ease(seg(p, 0.02, 0.15))
  const board = ease(seg(p, 0.17, 0.28))
  const camera = ease(seg(p, 0.32, 0.42))
  const wires = seg(p, 0.41, 0.5)
  const battery = ease(seg(p, 0.47, 0.57))
  const charge = ease(seg(p, 0.55, 0.62))
  const flash = seg(p, 0.62, 0.67)
  const travel = ease(seg(p, 0.66, 0.74))
  const upload = seg(p, 0.62, 0.66) * (1 - seg(p, 0.76, 0.8))
  const shrink = ease(seg(p, 0.76, 0.83))
  const room = ease(seg(p, 0.8, 0.86))
  const scan = seg(p, 0.84, 0.96)
  const answer = ease(seg(p, 0.95, 0.985))
  const on = charge > 0.6

  return (
    <svg viewBox="0 0 800 500" role="img" className="story-svg"
      aria-label="Drawing: glasses are built from a frame, a small computer board, a camera and a battery. A photo is sent to a server, which draws boxes around a phone, keys and a cup on a table.">
      {/* the glasses */}
      <g transform={`translate(${lerp(0, 8, shrink)} 0) scale(${lerp(1, 0.38, shrink)})`}>
        <g opacity={frame}>
          <path d={RIM} fill="#bcd8e2" fillOpacity=".35" />
          <path d={RIM} transform="translate(230 0)" fill="#bcd8e2" fillOpacity=".35" />
        </g>
        <g fill="none" stroke="#17211e" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
          <path d={RIM} pathLength="1" style={draw(frame)} />
          <path d={RIM} transform="translate(230 0)" pathLength="1" style={draw(frame)} />
          <path d="M370 222Q400 196 430 222" pathLength="1" style={draw(frame)} />
          <path d="M200 212L70 200Q52 199 48 222" pathLength="1" style={draw(frame)} />
          <path d="M600 212L730 200Q748 199 752 222" pathLength="1" style={draw(frame)} />
        </g>

        <g fill="none" strokeWidth="3" strokeLinecap="round">
          <path d="M616 166C640 146 660 150 668 168" stroke="#c0392b" pathLength="1" style={draw(wires)} />
          <path d="M184 186C260 140 540 132 634 170" stroke="#c0392b" pathLength="1" style={draw(wires)} />
        </g>

        <g opacity={clamp(board * 4)}
          transform={`translate(${lerp(320, 0, board)} ${lerp(-140, 0, board)}) rotate(${lerp(30, 0, board)} 680 185)`}>
          <rect x="632" y="168" width="96" height="36" rx="5" fill="#155e4c" />
          <rect x="642" y="173" width="44" height="26" rx="3" fill="#c9ced3" />
          <text x="664" y="190" fontSize="9" fontWeight="700" textAnchor="middle" fill="#17211e">ESP32</text>
          <rect x="727" y="179" width="9" height="14" rx="2" fill="#9aa3a8" />
          <circle cx="712" cy="178" r="9" fill="#ffb000" opacity={on ? 0.35 : 0} />
          <circle cx="712" cy="178" r="4" fill={on ? '#ffb000' : '#3a4a45'} />
        </g>

        <g opacity={clamp(camera * 4)} transform={`translate(0 ${lerp(-240, 0, camera)})`}>
          <rect x="576" y="148" width="40" height="38" rx="6" fill="#222" />
          <circle cx="596" cy="167" r="11" fill="#0b1320" stroke="#5b6466" strokeWidth="4" />
          <circle cx="592" cy="163" r="3" fill="#fff" opacity=".75" />
        </g>

        <g opacity={clamp(battery * 4)} transform={`translate(${lerp(-320, 0, battery)} 0)`}>
          <rect x="84" y="172" width="98" height="32" rx="6" fill="#fff" stroke="#17211e" strokeWidth="3" />
          <rect x="182" y="181" width="7" height="14" rx="2" fill="#17211e" />
          <rect x="88" y="176" width={lerp(0, 90, charge)} height="24" rx="3" fill="#2e9e5b" />
          <text x="133" y="193" fontSize="12" fontWeight="700" textAnchor="middle" fill="#17211e">LiPo</text>
        </g>

        <circle cx="596" cy="167" r={lerp(10, 150, flash)} fill="#fff8d8" opacity={flash > 0 && flash < 1 ? 1 - flash : 0} />
      </g>

      {/* the upload */}
      <g opacity={upload}>
        <path d="M672 70a24 24 0 0 1 46-10a20 20 0 0 1 34 18a16 16 0 0 1-8 30h-70a20 20 0 0 1-2-38z"
          fill="#fff" stroke="#0d5c4e" strokeWidth="4" />
        <text x="710" y="130" fontSize="15" textAnchor="middle" fill="#0d5c4e" fontWeight="700">server</text>
        {[18, 30, 42].map((r, i) => (
          <path key={r} d={`M${690 - r} ${150 - r * 0.2}A${r} ${r} 0 0 1 ${690 + r} ${150 - r * 0.2}`} fill="none"
            stroke="#0d5c4e" strokeWidth="4" strokeLinecap="round"
            opacity={0.25 + 0.75 * clamp(Math.sin(p * 90 - i) * 0.5 + 0.5)} />
        ))}
        <g transform={`translate(${lerp(570, 690, travel)} ${lerp(196, 60, travel)}) scale(${lerp(1, 0.55, travel)})`}
          opacity={travel > 0 && travel < 1 ? 1 : travel >= 1 ? 0 : 0.0}>
          <rect x="-30" y="-22" width="60" height="44" rx="4" fill="#fff" stroke="#17211e" strokeWidth="3" />
          <rect x="-22" y="6" width="44" height="5" fill="#9a7552" />
          <rect x="2" y="0" width="14" height="6" fill="#17211e" />
        </g>
      </g>

      {/* what the camera saw */}
      <g opacity={room}>
        <rect x="270" y="120" width="510" height="360" rx="14" fill="#e6ece7" />
        <rect x="270" y="120" width="510" height="230" rx="14" fill="#eef2ee" />
        <rect x="660" y="150" width="80" height="110" rx="4" fill="#d6dfd9" stroke="#b9c4bd" strokeWidth="3" />
        <rect x="300" y="372" width="450" height="18" rx="5" fill="#9a7552" />
        <rect x="325" y="390" width="16" height="78" fill="#7d5d40" />
        <rect x="710" y="390" width="16" height="78" fill="#7d5d40" />
        <rect x="520" y="355" width="78" height="17" rx="4" fill="#17211e" />
        <g fill="none" stroke="#7a6a3a" strokeWidth="4">
          <circle cx="392" cy="362" r="9" />
          <path d="M400 362h22M414 362v6M420 362v5" />
        </g>
        <path d="M640 318h40v54h-40z M680 330q18 4 0 26" fill="#fff" stroke="#5b6b66" strokeWidth="3" />
        {[[275, 125], [775, 125], [275, 475], [775, 475]].map(([x, y]) => (
          <path key={`${x}${y}`} d={`M${x} ${y + (y < 300 ? 22 : -22)}V${y}H${x + (x < 500 ? 22 : -22)}`}
            fill="none" stroke="#0d5c4e" strokeWidth="4" />
        ))}
        <rect x="282" y={lerp(130, 466, scan)} width="486" height="3" fill="#0d5c4e"
          opacity={scan > 0 && scan < 1 ? 0.7 : 0} />
        <Found p={p} start={0.86} x={510} y={344} w={98} h={38} label="phone" />
        <Found p={p} start={0.89} x={374} y={344} w={58} h={36} label="keys" />
        <Found p={p} start={0.92} x={630} y={306} w={66} h={74} label="cup" />
        <text x="292" y="150" fontSize="14" fontWeight="700" fill="#47544f">EXAMPLE PHOTO</text>
      </g>

      <g opacity={answer} transform={`translate(0 ${lerp(16, 0, answer)})`}>
        <rect x="14" y="250" width="236" height="150" rx="14" fill="#fff" stroke="#0d5c4e" strokeWidth="4" />
        <text x="32" y="284" fontSize="15" fill="#47544f">You ask: “phone?”</text>
        <text x="32" y="322" fontSize="22" fontWeight="700" fill="#17211e">Phone on table</text>
        <text x="32" y="350" fontSize="22" fontWeight="700" fill="#17211e">at 1:00 PM</text>
        <text x="32" y="380" fontSize="15" fill="#47544f">just now</text>
      </g>
    </svg>
  )
}

export default function Story() {
  const ref = useRef(null)
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const { p, playing, setPlaying, jump } = usePlayback(ref, still)
  const active = still ? STEPS.length - 1 : STEPS.findLastIndex((s) => s.at <= p + 0.001)

  return (
    <section id="how" ref={ref} className={still ? 'story still' : 'story'} aria-labelledby="how-title">
      <div className="story-sticky">
        <div className="story-text">
          <h2 id="how-title">How it works</h2>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.title} className={still || i === active ? 'on' : ''} aria-current={i === active ? 'step' : undefined}>
                <h3>
                  {still ? s.title : (
                    <button type="button" className="step-btn" onClick={() => jump(s.at + 0.001)}>{s.title}</button>
                  )}
                </h3>
                {still && <p>{s.text}</p>}
              </li>
            ))}
          </ol>
          {!still && <p className="story-caption" aria-live="polite">{STEPS[active].text}</p>}
        </div>
        {still ? <Scene p={p} /> : (
          <button type="button" className="story-stage" onClick={() => setPlaying(!playing)}
            aria-label={playing ? 'Pause the animation' : 'Play the animation'}>
            <Scene p={p} />
            <span className={playing ? 'story-state' : 'story-state shown'} aria-hidden="true">
              {playing ? <Pause size={26} /> : <Play size={26} />}
            </span>
          </button>
        )}
      </div>
    </section>
  )
}
