import { useCallback, useEffect, useState } from 'react'
import { getJson } from './api.js'

const REFRESH_MS = 30000

function StatusStrip({ status }) {
  if (!status) return <div className="status">Checking the glasses…</div>
  return (
    <div className="status">
      <span className={status.online ? 'badge online' : 'badge offline'}>
        Glasses {status.online ? 'online' : 'offline'}
      </span>
      <span>Last upload: {status.last_upload_ago ?? 'never'}</span>
      <span>
        Battery: {status.battery_percent == null ? 'unknown' : `${status.battery_percent}% (approx.)`}
      </span>
    </div>
  )
}

function Results({ result }) {
  const { latest, history } = result
  if (!latest) {
    return <div className="card result"><p className="sentence">Not seen in the last 48 hours.</p></div>
  }
  const allToday = history.every((h) => h.day === 'Today')
  return (
    <>
      <div className="card result">
        <p className="sentence">{latest.sentence}</p>
        <p className="ago">{latest.ago}</p>
      </div>
      {history.length > 0 && (
        <section>
          <h2>{allToday ? 'Earlier today' : 'Earlier'}</h2>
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

export default function Dashboard() {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState(null)
  const [items, setItems] = useState(null)
  const [status, setStatus] = useState(null)
  const [offline, setOffline] = useState(false)
  const [tick, setTick] = useState(0) // bumps to refresh data
  const [submitted, setSubmitted] = useState(0) // Search button / Enter

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([getJson('/api/items', controller.signal), getJson('/api/status', controller.signal)])
      .then(([itemData, statusData]) => {
        setItems(itemData.items)
        setStatus(statusData)
        setOffline(false)
      })
      .catch((error) => error.name !== 'AbortError' && setOffline(true))
    return () => controller.abort()
  }, [tick])

  const search = useCallback((text, signal) => {
    getJson(`/api/search?q=${encodeURIComponent(text)}`, signal)
      .then((data) => {
        setResult(data)
        setOffline(false)
      })
      .catch((error) => error.name !== 'AbortError' && setOffline(true))
  }, [])

  // Search 300 ms after typing stops. Aborting drops answers to older text.
  const [typed, setTyped] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setTyped(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (!typed) return undefined
    const controller = new AbortController()
    search(typed, controller.signal)
    return () => controller.abort()
  }, [typed, tick, submitted, search])

  function submit(event) {
    event.preventDefault()
    setTyped(query.trim())
    setSubmitted((n) => n + 1)
  }

  function pick(item) {
    setQuery(item)
    setTyped(item)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function logout() {
    await fetch('/logout', { method: 'POST' })
    window.location.assign('/login')
  }

  // Never show an answer that belongs to different search text.
  const current = query.trim() && result?.query === query.trim() ? result : null

  return (
    <main>
      <header>
        <h1>Memory Glasses</h1>
        <button type="button" className="secondary" onClick={logout}>Log out</button>
      </header>

      <StatusStrip status={status} />
      {offline && <p className="error" role="alert">Cannot reach the server. Information may be old.</p>}

      <form className="search" onSubmit={submit} role="search">
        <label htmlFor="q">What are you looking for?</label>
        <div>
          <input
            id="q"
            type="search"
            placeholder="keys, wallet, phone…"
            value={query}
            maxLength={60}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
          <button type="submit">Search</button>
        </div>
      </form>

      <div aria-live="polite">{current && <Results result={current} />}</div>

      <section>
        <h2>Recently seen</h2>
        {items?.length === 0 && <p>Nothing has been seen in the last 48 hours.</p>}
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

      <footer>A memory aid for caregivers, not a medical device. Records are kept for 48 hours.</footer>
    </main>
  )
}
