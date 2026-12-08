import { useState } from 'react'
import Brand from './Brand.jsx'

export default function Login() {
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/login', { method: 'POST', body: new URLSearchParams({ password }) })
      if (response.ok) return window.location.assign('/app')
      const data = await response.json()
      setError(data.error || 'Could not log in.')
    } catch {
      setError('Cannot reach the server. It may be waking up; try again in a minute.')
    }
    setBusy(false)
  }

  return (
    <main className="login">
      <Brand full />
      <form className="panel" onSubmit={submit}>
        <h1>Log in</h1>
        <label htmlFor="password">Password</label>
        <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password"
          value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
        <label className="check">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password
        </label>
        <button type="submit" disabled={busy}>{busy ? 'Checking…' : 'Log in'}</button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
      <a href="/">What is this?</a>
    </main>
  )
}
