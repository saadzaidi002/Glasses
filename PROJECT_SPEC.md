# AI Memory Glasses: Web Backend and Dashboard

> Give this file to Claude Code (rename it to `CLAUDE.md` or keep it as `PROJECT_SPEC.md` in the project root) and ask it to build the project in the order of the "Build order" section.

## 1. What this project is

A university project: **memory glasses** for people with Alzheimer's or dementia and their caregivers.

- A small camera on the glasses (Seeed XIAO ESP32-S3 Sense) takes **one photo every minute** and uploads it over Wi-Fi to this website.
- The website sends the photo to an **AI vision model**, which describes where important everyday objects are.
- The website stores **only text**, for example `keys | on the table | 1:00 PM`, and **deletes the image immediately**. The image is never written to disk.
- A user opens the website, searches for "keys", and sees the **latest location and time**.
- Text records are kept for **48 hours** (2 days) and then deleted automatically.

## 2. Hard requirements (do not break these)

1. **Images are never stored.** Keep the JPEG in memory only, send it to the AI, then drop it. No disk writes, no database blobs, no logging of image bytes or base64.
2. **48-hour retention.** Any record older than 48 hours is deleted automatically (on startup and every 15 minutes).
3. **Device authentication.** The upload endpoint requires the `X-Device-Key` header to match the `DEVICE_KEY` environment variable. Wrong or missing key gives `401`.
4. **Dashboard authentication.** The search page and the `/api/*` endpoints (except `/healthz` and `/upload`) require a login with a single shared password (`APP_PASSWORD`), using a signed session cookie.
5. **No secrets in code.** API keys and passwords come from environment variables only.
6. **Privacy in the AI prompt.** The model must not identify people by name or face. If a person appears, it may say "a person" and nothing more.

## 3. Tech stack

| Part | Choice |
|---|---|
| Language | Python 3.11+ |
| Web framework | FastAPI + Uvicorn |
| Database | SQLite (file at `/data/memory.db`), accessed with the standard `sqlite3` module or SQLAlchemy |
| AI vision | Anthropic API (Messages API with an image block). Model name from the `ANTHROPIC_MODEL` env var (suggested: a small, cheap Claude model) |
| Frontend | One plain HTML page with vanilla JavaScript and CSS. No build step. |
| Scheduler | A background asyncio task (or APScheduler) for the cleanup job |
| Hosting | Fly.io (Docker + persistent volume) or any VPS. HTTPS is required. |
| Tests | pytest, with the AI call mocked |

## 4. Folder structure

```
memory-glasses-web/
├── CLAUDE.md                  # this file (or PROJECT_SPEC.md)
├── README.md                  # how to run, deploy, and test
├── requirements.txt
├── Dockerfile
├── fly.toml                   # only if deploying to Fly.io
├── .env.example
├── app/
│   ├── main.py                # FastAPI app, routes
│   ├── config.py              # reads environment variables
│   ├── auth.py                # device key check, dashboard login/session
│   ├── db.py                  # SQLite setup, queries, cleanup
│   ├── vision.py              # AI call, prompt, JSON parsing
│   ├── normalize.py           # object-name cleanup and synonyms
│   ├── battery.py             # mV to percent
│   └── static/
│       ├── index.html         # search page
│       ├── login.html
│       ├── app.js
│       └── style.css
└── tests/
    ├── test_upload.py
    ├── test_search.py
    ├── test_cleanup.py
    └── test_vision_parsing.py
```

## 5. Environment variables

| Name | Required | Example / note |
|---|---|---|
| `ANTHROPIC_API_KEY` | yes | secret |
| `ANTHROPIC_MODEL` | yes | name of a small vision-capable Claude model |
| `DEVICE_KEY` | yes | long random string; the glasses send it in `X-Device-Key` |
| `APP_PASSWORD` | yes | password for the dashboard |
| `SESSION_SECRET` | yes | long random string for signing cookies |
| `DB_PATH` | no | default `/data/memory.db` |
| `RETENTION_HOURS` | no | default `48` |
| `MAX_IMAGE_BYTES` | no | default `2000000` |
| `TZ_DISPLAY` | no | default `Asia/Karachi` (display only; store UTC) |

Create `.env.example` with these names and no real values.

## 6. The glasses firmware contract (already written, do not change the format)

The ESP32 sends this once a minute:

```
POST /upload
Content-Type: image/jpeg
X-Device-Key: <DEVICE_KEY>
X-Battery-mV: 3870          (integer, battery millivolts; may be missing or very low if no battery)
X-Device-Id: glasses-1      (optional; default "glasses-1")

<raw JPEG bytes, about 30–80 KB, 800x600>
```

- The body is the **raw JPEG**, not multipart and not base64.
- The firmware only looks at the HTTP status code, so keep responses small.
- The glasses send **no timestamp**. The server uses its own current UTC time.

## 7. API

### `POST /upload` (device)
1. Check `X-Device-Key`. Wrong or missing: `401`.
2. Reject bodies larger than `MAX_IMAGE_BYTES` with `413`.
3. Check the first bytes are a JPEG (`FF D8 FF`). Otherwise `415`.
4. Read `X-Battery-mV` and `X-Device-Id`; store a device heartbeat (see `device_status` table) even if the AI step fails.
5. Call the vision function with the bytes. On AI failure return `502` and store nothing except the heartbeat.
6. Save the parsed objects (see section 9) and return `200` with `{"ok": true, "items": <number saved or refreshed>}`.
7. The image bytes must be out of scope as soon as the AI call returns.

### `GET /api/search?q=<text>` (dashboard)
- Case-insensitive match on the item name. Also match known synonyms (see `normalize.py`), so "keys" finds "key bunch" and "car keys".
- Response:

```json
{
  "query": "keys",
  "latest": {
    "item": "keys",
    "location": "on the table",
    "seen_at": "2026-12-04T08:00:12Z",
    "seen_at_local": "1:00 PM",
    "ago": "5 minutes ago",
    "sentence": "Keys on table at 1:00 PM"
  },
  "history": [ { "item": "keys", "location": "on the sofa", "seen_at": "...", "seen_at_local": "..." } ]
}
```
- `history` holds up to 20 earlier sightings from the retention window, newest first.
- If nothing matches: `{"query": "...", "latest": null, "history": []}` and the UI says the item was not seen in the last 48 hours.

### `GET /api/items` (dashboard)
Latest sighting of every item currently in the database, newest first. Used for the "Recently seen" list.

### `GET /api/status` (dashboard)
```json
{ "device_id": "glasses-1", "last_upload_at": "...", "last_upload_ago": "2 minutes ago",
  "battery_mv": 3870, "battery_percent": 62, "online": true }
```
`online` is true if the last upload was less than 3 minutes ago.

### `POST /login`, `POST /logout`
Form post with the password; sets or clears the signed cookie.

### `GET /healthz`
Returns `{"ok": true}` with no auth. Used by the hosting platform.

## 8. Database (SQLite)

```sql
CREATE TABLE IF NOT EXISTS sightings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id   TEXT    NOT NULL,
  item        TEXT    NOT NULL,       -- normalised name, e.g. "keys"
  location    TEXT    NOT NULL,       -- short phrase, e.g. "on the table"
  note        TEXT,                   -- optional extra detail
  first_seen  TEXT    NOT NULL,       -- UTC ISO 8601
  last_seen   TEXT    NOT NULL        -- UTC ISO 8601
);
CREATE INDEX IF NOT EXISTS idx_sightings_item_last ON sightings(item, last_seen DESC);
CREATE INDEX IF NOT EXISTS idx_sightings_last ON sightings(last_seen);

CREATE TABLE IF NOT EXISTS device_status (
  device_id      TEXT PRIMARY KEY,
  last_upload_at TEXT NOT NULL,
  battery_mv     INTEGER
);
```

**Avoid duplicate spam.** The glasses upload every minute, so the same keys may be seen 60 times. When saving an object: if the newest row for the same `device_id` + `item` has the **same location** and its `last_seen` is within the last 15 minutes, update that row's `last_seen`. Otherwise insert a new row.

**Cleanup.** `DELETE FROM sightings WHERE last_seen < now - RETENTION_HOURS`. Run it on startup and every 15 minutes. Also delete stale `device_status` rows older than the retention window only if you want; keeping the single latest row is fine.

## 9. Vision step (`vision.py`)

Send the JPEG as a base64 image block to the Anthropic Messages API and ask for **strict JSON only**.

Suggested prompt:

```
You are helping a person with memory problems remember where everyday objects are.
Look at this photo taken from their glasses. List the important personal objects you can clearly see,
for example: keys, wallet, phone, glasses, medicine box or pills, remote control, bag, water bottle,
cup, book, laptop, charger, watch, documents.
For each object give a short location phrase relative to what is around it
("on the table", "on the sofa", "next to the TV", "in the person's hand", "on the bed").
Rules:
- Only include objects you can see clearly. Do not guess.
- Do not identify people. If a person is visible, you may use "a person" only.
- Ignore text on screens and documents; do not copy it.
- Use short lowercase singular names.
Return ONLY valid JSON in this exact shape, with no other text:
{"objects":[{"name":"keys","location":"on the table","confidence":0.9}]}
If there are no such objects return {"objects":[]}.
```

Handling:
- Parse the response JSON. If it is wrapped in code fences, strip them. If parsing fails, treat it as an AI failure (`502`).
- Drop objects with `confidence < 0.5`.
- Run names through `normalize.py`: lowercase, singular, trimmed, plus a small synonym map (`key`, `keys`, `car keys`, `key bunch` → `keys`; `mobile`, `smartphone`, `cell phone` → `phone`; `spectacles`, `eyeglasses` → `glasses`; `tablet`, `pills`, `medicine` → `medicine`; and so on). Keep the map in one dictionary so it is easy to extend.
- Set a request timeout of about 20 seconds and retry once on a network error.

## 10. Battery percentage (`battery.py`)

Rough LiPo mapping from millivolts (linear interpolation between points). Treat values below 600 mV as "no battery connected" and return `null`.

| mV | % |
|---|---|
| 4200 | 100 |
| 4100 | 90 |
| 4000 | 80 |
| 3900 | 65 |
| 3800 | 50 |
| 3700 | 35 |
| 3600 | 20 |
| 3500 | 10 |
| 3300 | 0 |

These percentages are approximate; label them "approx." in the UI.

## 11. Dashboard UI

Keep it simple, large text, and easy to read for older users and caregivers.

- **Login page:** one password field.
- **Main page:**
  - A large search box ("What are you looking for?") and a Search button. Search as the user types (debounced, 300 ms) and on Enter.
  - A big result card: the sentence ("Keys on table at 1:00 PM"), plus "5 minutes ago".
  - Under it, "Earlier today" with the history list.
  - A "Recently seen" section listing all items from `/api/items`, tap to search for that item.
  - A small status strip: glasses online or offline, last upload time, battery percent (approx.).
- Times shown in `Asia/Karachi` (12-hour format). Store and transport UTC.
- Mobile-friendly. High contrast. No heavy frameworks.
- When no result is found, show: "Not seen in the last 48 hours."

## 12. Security and privacy notes

- Compare keys with `hmac.compare_digest`.
- Add basic rate limiting on `/upload` (for example, no more than 10 requests per minute per IP) and on `/login`.
- Never log request bodies, base64 strings, API keys, or the password.
- Set `Secure`, `HttpOnly`, and `SameSite=Lax` on the session cookie.
- Add a short privacy note to the README: the glasses camera also records bystanders; use it only with the patient's and caregiver's consent; the system keeps text only and deletes images immediately; the AI provider receives each image for analysis.
- This is a memory aid for caregivers, **not a medical device**.

## 13. Deployment (Fly.io example)

- `Dockerfile`: Python slim image, install `requirements.txt`, run `uvicorn app.main:app --host 0.0.0.0 --port 8080`.
- Create a Fly volume and mount it at `/data` so SQLite survives restarts.
- Set secrets: `fly secrets set ANTHROPIC_API_KEY=... DEVICE_KEY=... APP_PASSWORD=... SESSION_SECRET=...`.
- Use a single instance (SQLite does not support several writers across machines).
- After deploy, the glasses' `SERVER_URL` becomes `https://<app-name>.fly.dev/upload`.
- The current firmware uses `setInsecure()` for HTTPS during testing. Mention in the README that certificate pinning can be added later.

## 14. How to test without the glasses

Simulate an upload with curl:

```bash
curl -X POST https://<host>/upload \
  -H "Content-Type: image/jpeg" \
  -H "X-Device-Key: $DEVICE_KEY" \
  -H "X-Battery-mV: 3870" \
  --data-binary @test.jpg
```

Then log in on the website and search for an object that is in `test.jpg`.

Tests to write (pytest, AI mocked):
- `/upload` with a wrong key returns 401; with a non-JPEG body returns 415; with an oversized body returns 413.
- A valid upload with a mocked AI response creates rows; a second identical upload within 15 minutes only updates `last_seen`; a different location creates a new row.
- If the AI call fails, `/upload` returns 502 and no sighting is saved, but the heartbeat is.
- Cleanup deletes rows older than 48 hours and keeps newer ones.
- `/api/search` returns the newest sighting first, matches synonyms, and requires login.
- Confirm no image bytes are ever written to disk (for example, assert the working directory and `/data` contain only the database file after an upload).

## 15. Build order for Claude Code

1. Project skeleton, `requirements.txt`, `.env.example`, config loading.
2. Database layer (`db.py`) and the cleanup job, with tests.
3. `normalize.py` and `battery.py`, with tests.
4. `vision.py` with a mockable client and parsing tests.
5. `/upload` and `/healthz`, with tests.
6. Login/session auth and the `/api/*` endpoints, with tests.
7. Frontend pages.
8. Dockerfile, `fly.toml`, README (run locally, test with curl, deploy, privacy note).
9. Run the full test suite and a local end-to-end check with a sample photo. Report anything you could not verify (for example, a real AI call without an API key).

## 16. Optional later improvements (do not build unless asked)

- Skip the AI call when the new photo is nearly identical to the previous one (compare small in-memory grayscale thumbnails) to save cost; just refresh `last_seen`.
- Daily summary view for caregivers.
- Push or SMS alert when the glasses go offline or the battery is low.
- Pin the server certificate in the ESP32 firmware instead of `setInsecure()`.
