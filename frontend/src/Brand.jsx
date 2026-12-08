import mark from './assets/logo-mark.png'
import fullLogo from './assets/logo-full.png'

// The official MemoLens logo. `full` shows the stacked logo with "AI memory glasses" (login page);
// otherwise the brain-with-glasses mark sits next to the wordmark.
export default function Brand({ full = false }) {
  if (full) {
    return (
      <a className="brand brand-full" href="/">
        <img src={fullLogo} alt="MemoLens, AI memory glasses" width="255" height="280" />
      </a>
    )
  }
  return (
    <a className="brand" href="/" aria-label="MemoLens home">
      <img src={mark} alt="" width="44" height="44" />
      <span className="wordmark" aria-hidden="true">Memo<span>Lens</span></span>
    </a>
  )
}
