import { useMemo, useState } from "react";
import { createProject } from "../../api/projectApi.js";
import Select from "../common/Select.jsx";

export default function UploadForm({ languages, onCreated }) {
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState("");
  const [source, setSource] = useState("hi-IN");
  const [targets, setTargets] = useState([]);
  const [progress, setProgress] = useState(null); // null = idle
  const [error, setError] = useState("");
  const busy = progress !== null;

  const selectable = useMemo(() => languages.filter((l) => l.code !== source), [languages, source]);

  function changeSource(code) {
    setSource(code);
    setTargets((t) => t.filter((x) => x !== code)); // a language can't be dubbed into itself
  }
  const toggle = (code) => setTargets((t) => (t.includes(code) ? t.filter((x) => x !== code) : [...t, code]));

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!file) return setError("Choose a video file.");
    if (targets.length === 0) return setError("Choose at least one target language.");
    setProgress(0);
    try {
      const { project } = await createProject({ file, title: title.trim(), sourceLanguage: source, targetLanguages: targets }, setProgress);
      onCreated(project);
    } catch (err) {
      setError(err.message);
      setProgress(null);
    }
  }

  return (
    <form className="panel upload" onSubmit={submit}>
      <h2>New dub</h2>

      <label className="field">
        <span>Video</span>
        <input type="file" accept="video/*" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>

      <label className="field">
        <span>Title (optional)</span>
        <input type="text" value={title} maxLength={120} disabled={busy} onChange={(e) => setTitle(e.target.value)} placeholder="Defaults to the file name" />
      </label>

      <div className="field">
        <span>Spoken language in the video</span>
        <Select
          label="Spoken language in the video"
          value={source}
          disabled={busy}
          onChange={changeSource}
          options={[{ value: "auto", label: "Detect automatically" }, ...languages.map((l) => ({ value: l.code, label: l.name }))]}
        />
      </div>

      <fieldset className="field" disabled={busy}>
        <legend>Dub into</legend>
        <div className="chips">
          {selectable.map((l) => (
            <label key={l.code} className={`chip ${targets.includes(l.code) ? "on" : ""}`}>
              <input type="checkbox" checked={targets.includes(l.code)} onChange={() => toggle(l.code)} />
              {l.name}
            </label>
          ))}
        </div>
      </fieldset>

      {busy && (
        <div className="progress" aria-label="Upload progress">
          <div className="progress-bar" style={{ width: `${progress}%` }} />
          <span>{progress < 100 ? `Uploading ${progress}%` : "Processing..."}</span>
        </div>
      )}
      {error && <p className="error">{error}</p>}

      <button type="submit" disabled={busy || languages.length === 0}>
        {busy ? "Uploading..." : "Upload and transcribe"}
      </button>
    </form>
  );
}