import Brand from './Brand.jsx'

const STEPS = [
  ['The glasses look', 'A small camera on the glasses takes a photo from time to time while you go about your day.'],
  ['The computer notes', 'It looks for everyday things such as a phone, keys or medicine, and notes where each one was.'],
  ['You ask', 'Type what you are looking for. You get the last place it was seen, and when.'],
]

/** An illustration of one answer. Clearly an example, not live data. */
function Example() {
  return (
    <figure className="example">
      <svg viewBox="0 0 360 230" role="img" aria-label="Drawing of a table with a phone on it, marked by a box">
        <rect width="360" height="230" rx="14" fill="#e6ece7" />
        <rect x="30" y="140" width="300" height="16" rx="5" fill="#9a7552" />
        <rect x="55" y="156" width="14" height="60" fill="#7d5d40" />
        <rect x="291" y="156" width="14" height="60" fill="#7d5d40" />
        <path d="M70 140v-34h34v34z M104 112q20 2 2 20" fill="#fff" stroke="#5b6b66" strokeWidth="3" />
        <rect x="180" y="124" width="62" height="16" rx="4" fill="#17211e" />
        <rect className="finder" x="170" y="110" width="82" height="38" rx="6" fill="none" stroke="#e09b12" strokeWidth="5" />
        <rect x="170" y="80" width="82" height="26" rx="5" fill="#e09b12" />
        <text x="211" y="98" textAnchor="middle" fontSize="17" fontWeight="700" fill="#17211e">phone</text>
      </svg>
      <figcaption>
        <span className="example-tag">Example</span>
        <strong>Phone on table at 1:00 PM</strong>
        <span>5 minutes ago</span>
      </figcaption>
    </figure>
  )
}

export default function Landing() {
  return (
    <>
      <a className="skip" href="#content">Skip to content</a>
      <header className="topbar">
        <Brand />
        <a className="button small" href="/app">Open dashboard</a>
      </header>
      <main id="content">
        <section className="hero">
          <div>
            <h1>“Where did I leave my keys?”</h1>
            <p className="lead">
              Memory Glasses help people with Alzheimer’s or dementia, and the people who care for them,
              find everyday things again.
            </p>
            <div className="actions">
              <a className="button" href="/app">Open dashboard</a>
              <a className="button secondary" href="#how">How it works</a>
            </div>
          </div>
          <Example />
        </section>

        <section id="how">
          <h2>How it works</h2>
          <ol className="steps">
            {STEPS.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="two">
          <div>
            <h2>What it can find</h2>
            <ul className="chips">
              {['phone', 'keys', 'wallet', 'glasses', 'medicine', 'remote control', 'bag', 'water bottle', 'cup',
                'book', 'laptop', 'charger', 'watch', 'documents', 'headphones', 'pen', 'shoes', 'umbrella',
                'keyboard', 'mouse'].map((name) => <li key={name}>{name}</li>)}
            </ul>
            <p>Large, clear things in good light are found most often. Small ones like keys are often missed.</p>
          </div>
          <div>
            <h2>Your privacy</h2>
            <ul className="plain">
              <li>Records of where things were are deleted after 48 hours.</li>
              <li>Only the last few photos are held, in memory, so you can check the camera. A restart erases them.</li>
              <li>The photos and records are behind a password.</li>
              <li>The camera also sees other people. Use it only with the patient’s and caregiver’s consent.</li>
            </ul>
          </div>
        </section>
      </main>
      <footer>A university project. A memory aid for caregivers, not a medical device.</footer>
    </>
  )
}
