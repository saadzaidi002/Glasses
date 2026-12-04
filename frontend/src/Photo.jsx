const percent = (value) => `${value * 100}%`

function Box({ box, label, weak }) {
  const [x0, y0, x1, y1] = box
  return (
    <span className={weak ? 'box weak' : 'box'}
      style={{ left: percent(x0), top: percent(y0), width: percent(x1 - x0), height: percent(y1 - y0) }}>
      <span>{label}</span>
    </span>
  )
}

/** A photo with a box around each thing the model found. `only` limits it to one item. */
export default function Photo({ photo, only }) {
  const found = photo.objects.filter((o) => o.box && (!only || o.item === only))
  const names = photo.objects.map((o) => o.item).join(', ')
  return (
    <div className="photo">
      <img src={`/api/photos/${photo.id}.jpg`} loading="lazy"
        alt={`Photo from the glasses, ${photo.ago}. Found: ${names || 'nothing'}`} />
      {found.map((o) => <Box key={o.item} box={o.box} label={o.item} />)}
      {!only && photo.possible.map((o) => <Box key={o.item} box={o.box} label={`${o.item}?`} weak />)}
    </div>
  )
}

export function PhotoSummary({ photo }) {
  if (photo.failed) return <p>The computer could not read this photo.</p>
  return (
    <>
      <p>
        {photo.objects.length
          ? <><strong>Found:</strong> {photo.objects.map((o) => `${o.item} (${o.location})`).join(', ')}</>
          : <strong>Nothing recognised</strong>}
      </p>
      {photo.possible.length > 0 && (
        <p className="muted">
          Not sure, so not saved: {photo.possible.map((o) => `${o.item} ${Math.round(o.score * 100)}%`).join(', ')}
        </p>
      )}
    </>
  )
}
