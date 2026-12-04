import { useState } from 'react'

export default function Login() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/login', { method: 'POST', body: new URLSearchParams({ password }) })
      if (response.ok) return window.location.assign('/')
      const data = await response.json()
      setError(data.error || 'Could not log in.')
    } catch {
      setError('Cannot reach the server.')
    }
    setBusy(false)
  }

  return (
    <main className="login">
      <h1>Memory Glasses</h1>
      <form className="card" onSubmit={submit}>
        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoFocus
        />
        <button type="submit" disabled={busy}>Log in</button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </main>
  )
}
