# AI Memory Glasses: web backend and dashboard

The glasses upload one photo a minute. The server asks an AI model where everyday objects are,
stores **text only**, throws the image away, and keeps the text for 48 hours.

Backend: Python (FastAPI) + SQLite. Dashboard: React (built with Vite, served by FastAPI).

> One change from `PROJECT_SPEC.md`: the spec asked for a plain HTML page with no build step.
> The dashboard is written in React instead, so it has a build step.

## Run locally (Windows PowerShell)

Needs Python 3.11+ and Node.js 20.19+. Run these from the project folder.

```powershell
python -m venv .venv
```

```powershell
.venv\Scripts\python -m pip install -r requirements-dev.txt
```

```powershell
npm --prefix frontend install
```

```powershell
npm --prefix frontend run build
```

Copy `.env.example` to `.env`, fill it in, and for local use set `DB_PATH=./data/memory.db`. Then:

```powershell
.venv\Scripts\python -m uvicorn app.main:create_app --factory --env-file .env --port 8080
```

Open <http://localhost:8080> and log in with `APP_PASSWORD`. Use Chrome, Edge or Firefox:
the session cookie is `Secure`, and some browsers (Safari) refuse it on plain http.

Without `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` the dashboard works but uploads return `502`.
Restart the server after editing `.env`.

### Sample data

```powershell
.venv\Scripts\python scripts\seed_demo.py
```

These records are made up. Remove them (this deletes **all** records) with:

```powershell
.venv\Scripts\python scripts\seed_demo.py --clear
```

### Working on the React code

Keep the server above running, then run `npm --prefix frontend run dev` and open the address it prints.

## Test

```powershell
.venv\Scripts\python -m pytest
```

The AI call is mocked.

### Simulate the glasses

Put a JPEG named `test.jpg` in the folder and use your `DEVICE_KEY`:

```powershell
curl.exe -X POST http://localhost:8080/upload -H "Content-Type: image/jpeg" -H "X-Device-Key: YOUR_DEVICE_KEY" -H "X-Battery-mV: 3870" --data-binary "@test.jpg"
```

Then search the dashboard for an object in the photo.

## Deploy (Fly.io)

1. Change `app` in `fly.toml` to your own name, then `fly apps create <name>`.
2. `fly volumes create memory_data --size 1 --region sin`
3. `fly secrets set ANTHROPIC_API_KEY=... ANTHROPIC_MODEL=claude-haiku-5-5 DEVICE_KEY=... APP_PASSWORD=... SESSION_SECRET=...`
4. `fly deploy --ha=false` (SQLite: keep exactly **one** machine).
5. Set the glasses' `SERVER_URL` to `https://<name>.fly.dev/upload`.

HTTPS is required. The current firmware uses `setInsecure()` during testing, which does not check the
server certificate; certificate pinning can be added later.

## Privacy

- The glasses camera also records bystanders. Use it only with the patient's and caregiver's consent.
- The database stores text only. Images are never written to disk or logged.
- If `KEEP_PHOTOS` is above 0 (the Hugging Face Space uses 20), the last photos are held **in memory**
  and shown after login, until a restart or 48 hours. This differs from `PROJECT_SPEC.md`; set 0 to turn it off.
- The AI provider receives each image for analysis, under its own data handling terms.
- The prompt tells the model not to identify people. This is an instruction to the model, not a guarantee.

This is a memory aid for caregivers. It is **not a medical device**.

## Connect the real glasses over local Wi-Fi

The firmware (`memory_glasses.ino`) is used as it is. Only `SERVER_URL` and `DEVICE_KEY` change.

1. Put the PC and the glasses on the **same** network (the ESP32 needs 2.4 GHz).
2. Add `ANTHROPIC_API_KEY` to `.env`.
3. Stop any server already using port 8080, then run:

```powershell
.venv\Scripts\python scripts\start_for_glasses.py
```

4. Copy the two printed lines into the sketch and upload it (board **XIAO_ESP32S3**, **PSRAM: OPI PSRAM**).
5. If Windows asks about network access for Python, allow it for your network.

For a deployed site, `SERVER_URL` is `https://<name>.fly.dev/upload` and `DEVICE_KEY` is the value you
set with `fly secrets set`.

### Photo rotation

Photos are turned in memory before the AI sees them. `IMAGE_ROTATE_DEGREES` in `.env` is the clockwise
angle: `90` (default), `270`, `180` or `0`.

## Without an API key: local Hugging Face model

Uses [OWLv2](https://huggingface.co/google/owlv2-base-patch16-ensemble) on this computer. The photo never leaves it.
This differs from `PROJECT_SPEC.md`, which names the Anthropic API.

```powershell
.venv\Scripts\python -m pip install -r requirements-local.txt
```

```powershell
.venv\Scripts\python scripts\setup_local_model.py
```

Add `VISION_PROVIDER=local` to `.env` and restart the server. To go back, set `VISION_PROVIDER=claude`.

Limits: small objects are often missed or mistaken; location phrases are simple ("on the table",
"near the bed", "somewhere in view"); the confidence cut-off is `LOCAL_MIN_CONFIDENCE` (default 0.18,
not the spec's 0.5, because this model's scores are much lower). The Dockerfile does not include it.

## Pages

`/` introduction (public), `/login`, `/app` dashboard.

## Front end on Vercel

The model and database stay on the Hugging Face Space; Vercel serves only the React pages and
forwards `/api/*` to the Space (`frontend/vercel.json`). The glasses still upload to the Space.

1. In Vercel choose **Add New > Project** and import this GitHub repository.
2. Set **Root Directory** to `frontend`. Framework: Vite. No environment variables are needed.
3. Deploy. Later pushes to GitHub redeploy automatically.

If your Space has another name, change the address in `frontend/vercel.json`.
