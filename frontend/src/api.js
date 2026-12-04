export async function getJson(url, signal) {
  const response = await fetch(url, { signal })
  if (response.status === 401) {
    window.location.assign('/login')
    throw new Error('login required')
  }
  if (!response.ok) throw new Error(`request failed: ${response.status}`)
  return response.json()
}

// True when the browser holds a valid login cookie. Never redirects.
export async function isLoggedIn() {
  try {
    const response = await fetch('/api/status')
    return response.ok
  } catch {
    return false
  }
}
