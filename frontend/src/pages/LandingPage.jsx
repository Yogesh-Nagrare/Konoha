// import { useEffect, useState } from "react";
import { getLanguages } from "../api/projectApi.js";
import { useEffect, useRef, useState } from "react";

const ICONS = {
  mic: <><rect x="12" y="4" width="8" height="14" rx="4" /><path d="M7 15a9 9 0 0 0 18 0M16 24v4M11 28h10" /></>,
  translate: <><path d="M4 7h13M10.5 4v3M13 7c-1 5-4 9-8 11M7 11c2 3 5 5 9 6" /><path d="M18 27l5-12 5 12M19.8 23h6.4" /></>,
  voice: <><path d="M5 12h5l7-6v20l-7-6H5z" /><path d="M22 11a7 7 0 0 1 0 10M25 7a12 12 0 0 1 0 18" /></>,
  check: <><circle cx="16" cy="16" r="11" /><path d="M10.5 16.5l4 4 7-8" /></>,
  pencil: <><path d="M5 27l1.5-6L21 6.5 25.5 11 11 25.5z" /><path d="M18.5 9l4.5 4.5" /></>,
  download: <path d="M16 5v16M9 14l7 7 7-7M6 27h20" />,
};
const Icon = ({ name }) => <svg viewBox="0 0 32 32" aria-hidden="true">{ICONS[name]}</svg>;

const STEPS = [
  { n: 1, title: "Upload your clip", text: "Choose the video and the language spoken in it, or let the app detect it. The speech is transcribed and cut into lines at the natural pauses." },
  { n: 2, title: "Pick languages and voices", text: "Choose one or more target languages. Preview the available voices, pick one for each language, then press Start dubbing." },
  { n: 3, title: "Review, fix, export", text: "Every line gets a QA score. Edit any line, re-render just that one, or let AI shorten it to fit. Then download the audio, subtitles or finished video." },
];

const FEATURES = [
  { icon: "mic", tag: "Gnani.ai", title: "Transcribe", text: "Speech-to-text writes down every line and splits the video at its natural pauses." },
  { icon: "translate", tag: "Gnani.ai", title: "Translate to fit", text: "Each line is rewritten for the target language and trimmed so it lands inside its time slot." },
  { icon: "voice", tag: "Gnani.ai", title: "Speak naturally", text: "Preview the voices for each language, pick one, and the dub is spoken in it." },
  { icon: "check", tag: "QA", title: "Score every line", text: "The dub is transcribed back and compared with the text, then combined with a timing check. Weak lines are flagged for you." },
  { icon: "pencil", tag: "Editor", title: "Edit anything", text: "Change the wording, re-render a single line, or shorten it with AI. Nothing is locked." },
  { icon: "download", tag: "Export", title: "Take it with you", text: "Download the dubbed audio (.wav), the subtitles (.srt) or the finished video (.mp4)." },
];

function Scene() {
  const ink = "#1d1b18";
  return (
    <svg className="lp-scene" viewBox="0 0 320 190" role="img" aria-label="Illustration of a potted plant by a sunny window">
      <rect width="320" height="190" fill="#efe0c2" />
      <rect x="196" y="20" width="100" height="94" fill="#cfe1d6" stroke={ink} strokeWidth="3" />
      <path d="M246 20v94M196 67h100" stroke={ink} strokeWidth="3" />
      <circle cx="272" cy="43" r="12" fill="#d6452a" stroke={ink} strokeWidth="2.5" />
      <rect x="0" y="146" width="320" height="44" fill="#d9c3a5" stroke={ink} strokeWidth="3" />
      <rect x="204" y="128" width="64" height="18" fill="#d6452a" stroke={ink} strokeWidth="3" />
      <rect x="212" y="112" width="52" height="16" fill="#f6e9a8" stroke={ink} strokeWidth="3" />
      <path d="M104 110l7 36h46l7-36z" fill="#c8613b" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
      <rect x="98" y="98" width="76" height="14" rx="3" fill="#d97b52" stroke={ink} strokeWidth="3" />
      <path d="M136 98C134 76 138 56 136 34" fill="none" stroke="#4f6b45" strokeWidth="5" strokeLinecap="round" />
      <path d="M136 80C112 80 98 66 96 52c22-2 38 8 40 28z" fill="#7d9470" stroke={ink} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M136 62c22 2 38-10 42-26-22-4-40 6-42 26z" fill="#a7b891" stroke={ink} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M136 42C122 38 116 24 120 12c14 2 22 14 16 30z" fill="#7d9470" stroke={ink} strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  );
}

export default function LandingPage() {
  const [languages, setLanguages] = useState([]);

  const stepsRef = useRef(null);
  const [phase, setPhase] = useState("idle"); // idle -> intro -> done
  const [hits, setHits] = useState({});
  useEffect(() => {
    const el = stepsRef.current;
    if (!el) return;
    let timer;
    const start = () => { setPhase("intro"); timer = setTimeout(() => setPhase("done"), 5700); };
    if (!("IntersectionObserver" in window)) { start(); return () => clearTimeout(timer); }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { io.disconnect(); start(); }
    }, { threshold: 0.3 });
    io.observe(el);
    return () => { io.disconnect(); clearTimeout(timer); };
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    getLanguages().then((r) => setLanguages(r.languages)).catch(() => {});
  }, []);

  function toHow() {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("how")?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }

  return (
    <div className="landing">
      <section className="lp-hero">
        <div className="lp-hero-copy">
          <p className="lp-eyebrow">Video dubbing · Indian languages</p>
          <h1>Say it once.<br />Let it speak <em>their</em> language.</h1>
          <p className="lp-lede">
            Reach Studio dubs a video into Indian languages. It transcribes the speech, rewrites each line to fit its time slot,
            speaks it in a natural voice, and scores every line so you know exactly what to check.
          </p>
          <div className="lp-actions">
            <a className="lp-btn" href="#/">Open the studio →</a>
            <button type="button" className="lp-btn lp-btn-ghost" onClick={toHow}>See how it works</button>
          </div>
        </div>

        <div className="lp-art">
          <figure className="lp-frame">
            <div className="lp-shot">
              <Scene />
              <div className="lp-sub" lang="hi">आज हम आपको बताएंगे कि अपने घर पर पौधे कैसे उगाएं।</div>
            </div>
            <div className="lp-bar"><span className="lp-play" /><span className="lp-track"><i /></span></div>
          </figure>
          <div className="lp-note lp-note-mr">
            <span className="lp-tag">Marathi</span>
            <p lang="mr">आज आम्ही तुम्हाला घरी झाडे कशी लावायची हे सांगणार आहोत.</p>
          </div>
          <div className="lp-note lp-note-ta">
            <span className="lp-tag">Tamil</span>
            <p lang="ta">இன்று நாம் வீட்டில் செடிகளை எப்படி வளர்ப்பது என்று பார்க்கப் போகிறோம்.</p>
          </div>
          <p className="lp-caption">Example lines from a test run: Hindi in, Marathi and Tamil out.</p>
        </div>
      </section>

      <section id="how">
        <p className="lp-kicker">How it works</p>
        <h2 className="lp-h2">Three steps, one clip.</h2>
          <ol ref={stepsRef} className={`lp-steps ${phase}`}>
          {STEPS.map((s) => (
            <li
              key={s.n}
              className={`lp-step${hits[s.n] ? " hit" : ""}`}
              onPointerEnter={() => { if (phase === "done") setHits((h) => (h[s.n] ? h : { ...h, [s.n]: true })); }}
              onAnimationEnd={() => setHits((h) => (h[s.n] ? { ...h, [s.n]: false } : h))}
            >
              <span className="lp-num">{s.n}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <p className="lp-kicker">What you get</p>
        <h2 className="lp-h2">Everything between “upload” and “done”.</h2>
        <div className="lp-grid">
          {FEATURES.map((f) => (
            <article key={f.title} className="lp-card">
              <div className="lp-card-head">
                <span className="lp-icon"><Icon name={f.icon} /></span>
                <span className="lp-tag">{f.tag}</span>
              </div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      {languages.length > 0 && (
        <section>
          <p className="lp-kicker">Languages</p>
          <h2 className="lp-h2">Dub between these.</h2>
          <ul className="lp-langs">
            {languages.map((l) => <li key={l.code}>{l.name}</li>)}
          </ul>
          <p className="lp-langs-note">Pick the spoken language, then one or more different ones to dub into.</p>
        </section>
      )}

      <section className="lp-honest">
        <p className="lp-kicker">Honest by design</p>
        <h2 className="lp-h2">Placeholders never pass for the real thing.</h2>
        <p>
          If a speech or translation provider is switched off, the app says so on every page and marks the simulated
          lines with a mock tag. What you see labelled as real is real.
        </p>
      </section>

      <section className="lp-cta">
        <h2>Got a clip? Let’s dub it.</h2>
        <p>Upload it, pick a language, and hear it back.</p>
        <a className="lp-btn lp-btn-paper" href="#/">Open the studio →</a>
      </section>
    </div>
  );
}