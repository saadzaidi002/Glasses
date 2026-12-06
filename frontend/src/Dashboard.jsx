import { useEffect, useRef, useState } from 'react'
import { BatteryCharging, BatteryFull, BatteryLow, BatteryMedium } from 'lucide-react'
import { getJson } from './api.js'
import Brand from './Brand.jsx'
import ConnectGuide from './ConnectGuide.jsx'
import Photo, { PhotoSummary } from './Photo.jsx'

const REFRESH_MS = 3000 // new photos show up within a few seconds

function StatusStrip({ status }) {
  if (!status) return <div className="status">Checking the glasses…</div>
  return (
    <div className="status">
      <span className={status.online ? 'badge online' : 'badge offline'}>
        {status.online ? '● Glasses online' : '○ Glasses offline'}
      </span>
      <span>Last photo received: <strong>{status.last_upload_ago ?? 'never'}</strong></span>
      <BatteryInfo status={status} />
    </div>
  )
}

// Percentage comes from the battery voltage, so it is approximate; while plugged in it reads high.
function BatteryInfo({ status }) {
  const pct = status.battery_percent
  if (pct == null) return <span>Battery: <strong>not measured</strong></span>
  const plugged = status.online && status.charging === true
  const full = plugged && pct >= 98
  const low = !plugged && pct < 20
  const Icon = plugged ? (full ? BatteryFull : BatteryCharging) : pct >= 70 ? BatteryFull : pct >= 30 ? BatteryMedium : BatteryLow
  return (
    <span className={low ? 'battery low' : plugged ? 'battery charging' : 'battery'}>
      <Icon size={22} aria-hidden="true" />
      <span>
        Battery: <strong>{pct}%</strong>
        {plugged && <strong className="battery-tag">{full ? ' · Charged' : ' · Charging'}</strong>}
        {low && <strong className="battery-tag"> · Low, please charge</strong>}
        {!status.online && <span className="muted"> (last reported)</span>}
      </span>
    </span>
  )
}

function Result({ result, photos }) {
  const { latest, history } = result
  if (!latest) {
    return (
      <div className="panel result">
        <p className="sentence">Not seen in the last 48 hours.</p>
        <p>Check the recent photos below to see what the glasses are looking at.</p>
      </div>
    )
  }
  const photo = photos.find((p) => p.objects.some((o) => o.item === latest.item))
  return (
    <>
      <div className="panel result">
        <p className="sentence">{latest.sentence}</p>
        <p className="ago">{latest.ago}</p>
        {photo && (
          <figure>
            <Photo photo={photo} only={latest.item} />
            <figcaption>Latest photo with the {latest.item}: {photo.ago}</figcaption>
          </figure>
        )}
      </div>
      {history.length > 0 && (
        <section>
          <h2>{history.every((h) => h.day === 'Today') ? 'Earlier today' : 'Earlier'}</h2>
          <ul className="list">
            {history.map((h, index) => (
              <li key={index} className="row">
                <span><strong>{h.item}</strong> {h.location}</span>
                <span className="when">{h.day === 'Today' ? '' : `${h.day}, `}{h.seen_at_local}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function Photos({ data, onClear }) {
  const dialog = useRef(null)
  const [openId, setOpenId] = useState(null)
  const open = data.photos.find((p) => p.id === openId)

  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal()
    if (!open && dialog.current?.open) dialog.current.close()
  }, [open])

  if (!data.limit) return null
  const [latest] = data.photos
  const empty = data.photos.slice(0, 5).every((p) => p.objects.length === 0)

  return (
    <section>
      <div className="section-head">
        <h2>What the glasses see</h2>
        {latest && <button type="button" className="secondary small" onClick={onClear}>Delete photos</button>}
      </div>
      {!latest && <p>No photos yet. They appear here as the glasses send them.</p>}
      {latest && empty && (
        <div className="tips" role="status">
          <strong>Nothing is being recognised. Look at the photo and check:</strong>
          <ul>
            <li>Is the room bright enough?</li>
            <li>Is the object large in the picture? Try about half a metre to one metre away.</li>
            <li>Is the picture sideways or upside down? The rotation setting then needs changing.</li>
          </ul>
        </div>
      )}
      {latest && (
        <article className="panel latest">
          <Photo photo={latest} />
          <div>
            <h3>Latest photo</h3>
            <p className="muted">{latest.ago}, {latest.seen_at_local}</p>
            <PhotoSummary photo={latest} />
          </div>
        </article>
      )}
      <ul className="grid">
        {data.photos.slice(1).map((p) => (
          <li key={p.id}>
            <button type="button" className="thumb" onClick={() => setOpenId(p.id)}>
              <img src={`/api/photos/${p.id}.jpg`} alt="" loading="lazy" />
              <span>{p.seen_at_local}</span>
              <strong>{p.objects.map((o) => o.item).join(', ') || 'nothing found'}</strong>
            </button>
          </li>
        ))}
      </ul>
      <p className="muted">The last {data.limit} photos are held in memory only. A server restart erases them.</p>
      <dialog ref={dialog} onClose={() => setOpenId(null)} aria-label="Photo">
        {open && (
          <>
            <Photo photo={open} />
            <p className="muted">{open.day}, {open.seen_at_local}</p>
            <PhotoSummary photo={open} />
            <button type="button" onClick={() => setOpenId(null)}>Close</button>
          </>
        )}
      </dialog>
    </section>
  )
}

export default function Dashboard() {
  const [query, setQuery] = useState('')
  const [typed, setTyped] = useState('')
  const [result, setResult] = useState(null)
  const [items, setItems] = useState(null)
  const [status, setStatus] = useState(null)
  const [photos, setPhotos] = useState({ limit: 0, photos: [] })
  const [offline, setOffline] = useState(false)
  const [tick, setTick] = useState(0) // bumps to refresh data
  const [ready, setReady] = useState(false) // false until we know the user is logged in

  const failed = (error) => {
    if (error.name === 'AbortError' || error.message === 'login required') return
    setOffline(true)
    setReady(true)
  }

  useEffect(() => {
    const timer = setInterval(() => !document.hidden && setTick((t) => t + 1), REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const get = (url) => getJson(url, controller.signal)
    Promise.all([get('/api/items'), get('/api/status'), get('/api/photos')])
      .then(([itemData, statusData, photoData]) => {
        setItems(itemData.items)
        setStatus(statusData)
        setPhotos(photoData)
        setOffline(false)
        setReady(true)
      })
      .catch(failed)
    return () => controller.abort()
  }, [tick])

  // Search 300 ms after typing stops. Aborting drops answers to older text.
  useEffect(() => {
    const timer = setTimeout(() => setTyped(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (!typed) return undefined
    const controller = new AbortController()
    getJson(`/api/search?q=${encodeURIComponent(typed)}`, controller.signal).then(setResult).catch(failed)
    return () => controller.abort()
  }, [typed, tick])

  function submit(event) {
    event.preventDefault()
    setTyped(query.trim())
    setTick((t) => t + 1)
  }

  function pick(item) {
    setQuery(item)
    setTyped(item)
    window.scrollTo({ top: 0 })
  }

  async function clearPhotos() {
    if (!window.confirm('Delete all photos now?')) return
    await fetch('/api/photos', { method: 'DELETE' })
    setTick((t) => t + 1)
  }

  async function logout() {
    await fetch('/api/logout', { method: 'POST' })
    window.location.assign('/')
  }

  // Never show an answer that belongs to different search text.
  const current = query.trim() && result?.query === query.trim() ? result : null

  if (!ready) return <p className="opening" role="status">Opening the dashboard…</p>

  return (
    <>
      <header className="topbar">
        <Brand />
        <button type="button" className="secondary small" onClick={logout}>Log out</button>
      </header>
      <main className="dashboard">
        <StatusStrip status={status} />
        {status && (
          // Open by itself while the glasses are offline; a click away once they are online.
          <details className="connect-box" key={status.online ? 'online' : 'offline'} open={!status.online}>
            <summary>{status.online ? 'How to connect the glasses to Wi-Fi' : 'Glasses offline? Connect them to Wi-Fi'}</summary>
            <ConnectGuide />
          </details>
        )}
        {offline && <p className="error" role="alert">Cannot reach the server. Information may be old.</p>}

        <form className="search" onSubmit={submit} role="search">
          <label htmlFor="q">What are you looking for?</label>
          <div>
            <input id="q" type="search" placeholder="phone, keys, wallet…" value={query} maxLength={60}
              onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
            <button type="submit">Search</button>
          </div>
        </form>

        <div aria-live="polite">{current && <Result result={current} photos={photos.photos} />}</div>

        <section>
          <h2>Recently seen</h2>
          {items?.length === 0 && <p>Nothing has been recognised in the last 48 hours.</p>}
          <ul className="list">
            {items?.map((i) => (
              <li key={i.item}>
                <button type="button" className="row item" onClick={() => pick(i.item)}>
                  <span><strong>{i.item}</strong> {i.location}</span>
                  <span className="when">{i.ago}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <Photos data={photos} onClear={clearPhotos} />
      </main>
      <footer>A memory aid for caregivers, not a medical device. Records are kept for 48 hours.</footer>
    </>
  )
}
