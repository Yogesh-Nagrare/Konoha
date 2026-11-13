# Konoha

Dub a Hindi or Hinglish video into other Indian languages. You upload one video and get dubbed audio, subtitles and a quality score for every line, with timing fitted to the original and an editor to fix whatever the checks flag.

Built solo for Gnani.ai's Great Indian AI Internship Challenge.

| | |
|---|---|
| Live app | _https://konoha-omega.vercel.app/#/welcome_ |
| Demo video | _https://drive.google.com/file/d/13NfY2Z6ChnRSYU-NqOKxDOf4yXVTJV44/view?usp=sharing_ |
| API health check | _https://konoha-c49k.onrender.com_`/api/health` |

> **About the live app.** It runs on free hosting that sleeps after about 15 minutes without traffic and **clears uploaded files whenever it restarts**. Open it a minute before trying it. Projects whose files were cleared show as *Expired*, and you upload the video again.

---

## What it does

1. **Upload** a video and choose the spoken language and one or more target languages. Any of the ten languages Gnani supports (Hindi, English, Bengali, Gujarati, Kannada, Malayalam, Marathi, Punjabi, Tamil, Telugu) can be a target, as long as it differs from the source.
2. **Transcribe.** The audio is cut at pauses into segments, and each segment is transcribed with Gnani Prisma.
3. **Dub.** For each target language, every line is translated, spoken with a Gnani Timbre voice you choose, and fitted to the time slot of the original line.
4. **Check.** Every line gets a quality score from how well it fits its slot and how closely the spoken audio matches the text. Weak lines are flagged.
5. **Fix.** An editor lets you change a line's text, shorten it with AI, or re-render it, then hear the result next to the original.
6. **Export** the dubbed audio (`.wav`), subtitles (`.srt`) and a video (`.mp4`).

Live progress is streamed to the page, so you can watch a dub being made.

## How it works

```
Browser (React) --upload--> Express API --> MongoDB (projects, segments, versions, scores, jobs)
      ^                         |
      '---- live status (SSE) --'
                                v
                   Job queue (stored in MongoDB), worker runs inside the API process
                                |
        ingest job (once per video)            dub job (once per target language)
        1 extract audio (ffmpeg)               1 translate each line (LLM)
        2 split at pauses                      2 speak it (Gnani Timbre)
        3 transcribe each segment (Prisma)     3 fit it to its slot
        4 save segments and language           4 mix one track and write the .srt
                                               5 score each line
```

**Timing fit.** Gnani's speech-to-text API returns text without timestamps, so segment times come from pause detection (ffmpeg `silencedetect`). When a spoken line is longer than its slot, the app first raises the voice speed (Timbre accepts 0.85 to 1.15), and only if that cannot close the gap does it ask the LLM to shorten the line. It tries at most three renders, keeps the best one, and flags the line if it still does not fit. A clip is never allowed to run into the next line: the tail is cut with a short fade and the line is flagged.

**Quality score.** `timing score` is 1.0 up to a 3% overrun and falls in a straight line to 0 at 30%. `match score` is the character-level similarity between the line's text and what Prisma hears when it transcribes the dub back. The final score is the **worse** of the two, and a line is flagged below 0.7. If the back-transcription could not run (mock mode, a failure, or a clip over 30 seconds), the score is timing only and is marked as such. A similarity is never invented. The 30% and 0.7 values are starting points that have not been tuned.

## Gnani models

| Model | Used for | How |
|---|---|---|
| Prisma v2.5 (speech-to-text) | Transcribing each segment, and back-transcribing dubs for the quality score | REST `POST /stt/v3`. 30-second limit per request, text only |
| Timbre v2.5 (text-to-speech) | Speaking the dubbed lines | REST `POST /api/v1/tts/inference`. 42 voices, each tied to one language |
| Timbre v3.0 (text-to-speech) | Multilingual voices offered in the voice picker | Same endpoint with `model: timbre-v3.0`. 13 voices that speak all ten languages |
| Evon v3.3 | **Not used.** See below | An adapter exists |

The app calls Gnani one request at a time, because the API key allows one active request. Calls retry with backoff on rate limits and server errors and fail immediately on errors that cannot fix themselves (bad key, no credit, bad input).

### Where this deviates from the brief

- **Evon is not used.** Its Hugging Face page states that no Inference Provider hosts it, and running the 30B model needs a GPU, which free hosting does not offer. The translation layer is built so Evon can be plugged in: set `LLM_PROVIDER=evon` and point `EVON_URL` at an OpenAI-compatible endpoint. That path has only been exercised with stubbed responses in unit tests, not against a live Evon endpoint.
- **Translation is done by a hosted LLM**: Google's Gemini API through its OpenAI-compatible endpoint, with the model set in `.env` (tested with `gemini-3.1-flash-lite`). Any OpenAI-compatible provider works by changing three variables.

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React and Vite (JavaScript), hosted on Vercel |
| Backend | Node.js and Express (ES modules), hosted on Render |
| Database | MongoDB Atlas with Mongoose |
| Job queue | A small queue stored in MongoDB (no Redis): atomic claiming, retries with backoff, duplicate protection, recovery of jobs left behind by a crashed process |
| Live status | Server-sent events |
| Media | ffmpeg through `ffmpeg-static` and `ffprobe-static`, called directly with `child_process`. Nothing to install |
| Validation and uploads | zod, multer |
| Tests | Node's built-in test runner |

## Run it locally

You need **Node.js 20 or newer** (developed on Node 22) and a **MongoDB database**. Atlas's free tier works. You do not need ffmpeg installed, and you do not need a Gnani key to try the app in mock mode.

```bash
git clone <this repo>
cd <repo folder>

cd backend && npm install
cp .env.example .env          # on Windows PowerShell: Copy-Item .env.example .env
# edit .env and set MONGODB_URI
npm start                      # API and worker on http://localhost:5000

# in a second terminal
cd frontend && npm install
npm run dev                    # app on http://localhost:5173
```

Open `http://localhost:5173`, upload a short clip of your own voice (Hindi, with a pause of about a second between sentences), choose a target language and press **Start dubbing**.

**Mock mode is the default.** With `MOCK_STT`, `MOCK_TTS` and `LLM_PROVIDER` left on their mock values, no provider is called and no credit is spent. The whole pipeline runs, but transcripts are placeholders, translations are labelled `[MOCK ...]` and the voice is a quiet tone. Every mock output is labelled in the page and a banner says which providers are simulated.

### Switching on the real providers

Switch them on one at a time, restarting the backend after each change (`.env` is read only at startup):

| Step | Change in `backend/.env` | What it spends |
|---|---|---|
| 1. Real transcription | `GNANI_API_KEY=...` and `MOCK_STT=false` | One Gnani speech call per segment |
| 2. Real translation | the three `FALLBACK_LLM_*` values, then `LLM_PROVIDER=fallback` | Calls to your LLM provider only |
| 3. Real voice | `MOCK_TTS=false`, then **Re-dub (replace mock output)** in the page | About one to three Gnani voice calls per segment |
| 4. Real quality check | `QA_BACKTRANSCRIBE=true` | One more Gnani speech call per segment |

With the key missing, the server refuses to start with any real Gnani switch on, so nothing can be spent by accident. Every real Gnani call is logged as `[gnani] POST ... (real calls this run: N)`.

On Windows, keep `STORAGE_DIR` outside any OneDrive folder (for example `C:/konoha-storage`). Syncing locks files while ffmpeg is writing them.

## Configuration

All settings live in `backend/.env`. `backend/.env.example` lists every one with safe defaults.

| Variable | Default | Meaning |
|---|---|---|
| `MONGODB_URI` | required | MongoDB connection string |
| `PORT` | `5000` | API port (set by the host in production) |
| `FRONTEND_URL` | `http://localhost:5173` | Allowed browser origin(s) for CORS, comma separated |
| `GNANI_API_KEY` | empty | Gnani key. Required when any Gnani switch is real |
| `GNANI_BASE_URL` | `https://api.vachana.ai` | Gnani API host |
| `STT_MODEL`, `TTS_MODEL` | `prisma-v2.5`, `timbre-v2.5` | Models used |
| `SOURCE_LANGUAGE` | `auto` | Default spoken language. The page always sends an explicit choice |
| `MOCK_STT`, `MOCK_TTS` | `true` | Use simulated speech-to-text / text-to-speech |
| `QA_BACKTRANSCRIBE` | `true` | Run the back-transcription part of the quality score |
| `LLM_PROVIDER` | `mock` | `mock`, `fallback` or `evon` |
| `FALLBACK_LLM_BASE_URL`, `_API_KEY`, `_MODEL` | empty | Any OpenAI-compatible provider |
| `FALLBACK_LLM_TOKEN_PARAM`, `_MAX_TOKENS`, `_TEMPERATURE`, `_EXTRA_BODY` | `max_tokens`, `1024`, empty, empty | Provider quirks. Empty temperature uses the provider's default |
| `EVON_URL`, `EVON_MODEL`, `EVON_API_KEY`, `EVON_DISABLE_THINKING` | empty / `true` | Used only when `LLM_PROVIDER=evon` |
| `DUB_CONCURRENCY`, `WORKER_CONCURRENCY` | `1`, `1` | Parallel segments in a dub, and parallel jobs |
| `MAX_FIT_TRIES` | `3` | Renders tried per line when fitting its slot |
| `QA_FLAG_THRESHOLD` | `0.7` | Lines scoring below this are flagged |
| `MAX_UPLOAD_MB`, `MAX_VIDEO_SEC` | `200`, `60` | Upload size and video length limits |
| `SILENCE_DB`, `MIN_SILENCE_SEC`, `MAX_SEGMENT_SEC` | `-35`, `0.35`, `25` | How video is cut into segments. A lower `MIN_SILENCE_SEC` gives more, shorter segments |
| `STORAGE_DIR` | `./storage` | Where uploads, temporary audio and exports are written |

## API

| Method and path | Purpose |
|---|---|
| `GET /api/health` | Database state, which providers are real or mock, uptime |
| `GET /api/languages` | The ten supported languages |
| `GET /api/voices` | The voices available for each language, with a default |
| `POST /api/projects` | Upload a video (multipart: `video`, `title`, `sourceLanguage`, `targetLanguages`) |
| `GET /api/projects`, `GET /api/projects/:id` | List projects, or one project with its segments and scores |
| `GET /api/projects/:id/video` | Stream the original video |
| `GET /api/projects/:id/events` | Live status (server-sent events) |
| `POST /api/projects/:id/dub` | Start dubbing. Optional body: `languages`, and `voices` (a voice per language) |
| `PATCH /api/projects/:id/segments/:segmentId/:language` | Edit a line's text |
| `POST /api/projects/:id/segments/:segmentId/:language/render` | Re-render a line. Optional body: `autoShorten`, `forceShorten` |
| `GET /api/projects/:id/exports/:language/{audio,srt,video}` | Download the dub as `.wav`, `.srt` or `.mp4` |

The exported `.mp4` keeps the original video stream and **replaces the original soundtrack** with the dub. The `.srt` is a separate file.

## Project structure

```
backend/
  src/
    config/        environment, database
    models/        Project, Segment, Version, Score, Job
    routes/        URL to controller
    controllers/   request handling
    providers/     every outside call: speech-to-text, translator, text-to-speech, voices, languages
    jobs/          the queue, the ingest job, the dub job, live events
    pipeline/      the steps: extract audio, split at pauses, fit timing, mix, score, subtitles, export video
    middleware/    upload handling, rate limiting
    utils/         helpers
  scripts/         one-off tools (see below)
  tests/
frontend/
  public/voice-samples/   recorded voice previews
  src/
    api/  hooks/  lib/  pages/  components/  styles/
```

All provider calls go through `src/providers/`, and each has a mock mode, so the rest of the code does not depend on any outside service.

**Scripts** (run from `backend/`)

| Script | What it does |
|---|---|
| `scripts/smokeGnani.js` | Makes a few real Gnani calls to check the key and the voice and speech round trip |
| `scripts/listModels.js` | Lists the models your LLM key can see |
| `scripts/smokeLlm.js` | Translates one Hindi sentence into Marathi and Tamil with your configured LLM and prints the result |
| `scripts/generateVoiceSamples.js` | Records the voice previews. Prints a plan and spends nothing unless you pass `--yes` |
| `scripts/probeFile.js` | Prints the streams and duration of a media file |
| `scripts/testWithDb.js` | Runs the tests against a separate test database |

## Testing

```bash
cd backend
npm test            # logic tests; the ones that need a database are skipped
npm run test:db     # everything, using a separate database named reach-studio-test
```

The tests that touch the database also refuse to run unless the providers are mock, so they can never spend an API credit. To run the whole suite, set the mock switches for that terminal:

```powershell
# PowerShell
$env:MOCK_STT="true"; $env:MOCK_TTS="true"; $env:LLM_PROVIDER="mock"
npm run test:db
Remove-Item Env:MOCK_STT, Env:MOCK_TTS, Env:LLM_PROVIDER
```
```bash
# bash
MOCK_STT=true MOCK_TTS=true LLM_PROVIDER=mock npm run test:db
```

Last full run: _(add the number of tests and the date)_.

What the tests cover: the language rules, pause detection, the timing-fit loop, audio mixing, subtitle formatting, the queue (claiming, retries, stale locks), the ingest and dub jobs end to end with mock providers, the quality scoring, editing and re-rendering, video export, and request building for the speech, voice and LLM providers. Real provider responses are **not** part of the automated tests. Those were checked by hand.

## Deploying

- **Backend on Render** (web service, Node, root directory `backend`, build `npm install`, start `npm start`, health check `/api/health`). Use a separate database name from your local one, allow Render's addresses in Atlas Network Access, and set `FRONTEND_URL` to the exact Vercel address with no trailing slash.
- **Frontend on Vercel** (root directory `frontend`, Vite). Set `VITE_API_URL` to the Render address, without a trailing slash. It is baked in at build time, so changing it needs a redeploy. Routing uses the URL hash, so no rewrite rules are needed.
- On Render, set `STORAGE_DIR=/tmp/<folder>` and leave `PORT` unset.

Free Render instances sleep when idle, have a temporary disk, and may restart at any time. Anything uploaded is lost on a restart, and a project whose files are gone is marked *Expired* at boot.

## Design decisions

- **No Redis.** The job queue lives in MongoDB. Jobs survive restarts, which matters on hosting that restarts services, and there is no extra paid service to run.
- **Speed before shortening.** Raising the voice speed costs nothing and keeps the original wording. The LLM is asked to shorten only when speed alone cannot fit the line.
- **A human's wording is never rewritten.** A line you edited is spoken as written, and the app only adjusts its speed. Re-dubbing with a new voice keeps lines a real model already translated, so changing the voice never translates again.
- **Honest scores.** A mock result is labelled as mock, a missing back-transcription is marked as timing only, and a line that cannot be made to fit is flagged instead of hidden.
- **Failures stop early.** After the first provider failure in a job, no more paid calls are made. Retries resume from the lines already done.

## Known limitations

- **Evon is not used**, as explained above, and translation quality for each language pair has not been checked by a native speaker of every language. Have a speaker read the dubbed lines before relying on them. _(Add a reviewer note here if you had one.)_
- **Choose the spoken language yourself.** Automatic language detection uses a different Gnani model and has not been tested.
- **Hindi and Marathi share a script**, so the check that catches output in the wrong script cannot tell those two apart.
- **Segments follow pauses.** A run of speech with no pause longer than `MAX_SEGMENT_SEC` is cut into equal parts, which can land mid-word.
- **The dubbed video has no background music or original sound.** The dub replaces the original soundtrack.
- **Quality thresholds are untuned.** Numbers and digits can lower the match score without being real errors.
- **Voice previews in other languages.** Multilingual voices reuse a preview recorded in another language. The character of the voice carries over, but its accent in your language may differ. Voices without a recorded preview link to [Gnani's playground](https://app.gnani.ai/voice/text-to-speech).
- **No accounts, by design.** Anyone with the link can use the app. Upload size, video length and request rate limits protect the API key, but the app is not meant to hold private content.
- **Short videos only.** The default limit is 60 seconds, to keep the API usage small.

## Data and privacy

The project uses only self-recorded or synthetic data, and the repository contains no third-party media. The voice preview clips are synthetic audio generated with Gnani Timbre.

When you dub a video, its audio is sent to Gnani for transcription and its text to the configured translation provider. Check those providers' terms before uploading anything sensitive. Never commit `backend/.env`. It holds your keys.

## License

_(Choose a license and add it here. None is set yet.)_

## Acknowledgements

Speech and voice by [Gnani.ai](https://gnani.ai) (Prisma and Timbre through the Vachana API). Translation through the Gemini API.
