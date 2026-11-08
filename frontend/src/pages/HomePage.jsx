import { useCallback, useEffect, useRef, useState } from "react";
import { getLanguages, listProjects } from "../api/projectApi.js";
import { projectLink } from "../hooks/useRoute.js";
import UploadForm from "../components/upload/UploadForm.jsx";
import StatusBadge from "../components/common/StatusBadge.jsx";

const ACTIVE = new Set(["uploaded", "ingesting", "dubbing"]);

export default function HomePage() {
  const [languages, setLanguages] = useState([]);
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      setProjects((await listProjects()).projects);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    getLanguages().then((r) => setLanguages(r.languages)).catch((e) => setError(e.message));
    refresh();
  }, [refresh]);

  const anyActive = projects?.some((p) => ACTIVE.has(p.status));
  useEffect(() => {
    if (!anyActive) return;
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [anyActive, refresh]);


  const listRef = useRef(null);
  const started = useRef(false);
  const [phase, setPhase] = useState("idle"); // idle -> intro -> done
  const [hits, setHits] = useState({});
  const count = projects?.length ?? 0;
  useEffect(() => {
    const el = listRef.current;
    if (!el || count === 0 || started.current) return;
    const start = () => {
      started.current = true;
      setPhase("intro");
      setTimeout(() => setPhase("done"), (Math.min(count, 12) - 1) * 350 + 3750);
    };
    if (!("IntersectionObserver" in window)) { start(); return; }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { io.disconnect(); start(); }
    }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, [count]);
  const nameOf = (code) => languages.find((l) => l.code === code)?.name ?? code;

  return (
    <div className="home">
      <p className="intro-note">Upload a clip, pick the languages, and get a dub, subtitles and a QA score for every line.</p>
      <UploadForm languages={languages} onCreated={(p) => (window.location.hash = projectLink(p.id))} />

      <section className="panel">
        <h2>Projects{projects?.length ? <span className="count">{projects.length}</span> : null}</h2>
        {error && <p className="error">{error}</p>}
        {projects === null && !error && <p className="empty">Loading...</p>}
        {projects?.length === 0 && <p className="empty">Nothing pinned yet. Upload a video to start.</p>}
        <ul ref={listRef} className={`project-list ${phase}`}>
            {projects?.map((p, i) => (
            <li
              key={p.id}
              className={hits[p.id] ? "hit" : undefined}
              style={{ "--i": Math.min(i, 11) }}
              onPointerEnter={() => { if (phase === "done") setHits((h) => (h[p.id] ? h : { ...h, [p.id]: true })); }}
              onAnimationEnd={(e) => { if (e.target === e.currentTarget) setHits((h) => (h[p.id] ? { ...h, [p.id]: false } : h)); }}
            >
              <a href={projectLink(p.id)} className="project-row">
                <div>
                  <strong>{p.title}</strong>
                  <div className="muted small">
                    {p.detectedLanguage ? `Spoken: ${nameOf(p.detectedLanguage)} · ` : ""}
                    Dub into: {p.targetLanguages.map(nameOf).join(", ")}
                  </div>
                  {(p.status === "failed" || p.status === "expired") && p.error && <div className="error small">{p.error}</div>}
                </div>
                <StatusBadge status={p.status} />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}