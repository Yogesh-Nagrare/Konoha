import { useEffect, useState } from "react";
import useProject from "../hooks/useProject.js";
import { useLocalSave, useLocalCopy } from "../hooks/useLocalCopy.js";
import { getLanguages, getVoices, getVoiceSamples, startDubbing } from "../api/projectApi.js";
import StatusBadge from "../components/common/StatusBadge.jsx";
import DubPanel from "../components/editor/DubPanel.jsx";
import LanguageTabs from "../components/editor/LanguageTabs.jsx";
import PlayerPanel from "../components/editor/PlayerPanel.jsx";
import SegmentList from "../components/editor/SegmentList.jsx";

export default function EditorPage({ id }) {
  const { data, error, live, reload } = useProject(id);
  const [languages, setLanguages] = useState([]);
  const [catalog, setCatalog] = useState({});
  const [choices, setChoices] = useState({});
  const [active, setActive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [audioVersion, setAudioVersion] = useState(0);
  const [samples, setSamples] = useState({});

  useEffect(() => {
    getLanguages().then((r) => setLanguages(r.languages)).catch(() => {});
    getVoices().then((r) => setCatalog(r.voices)).catch(() => {});
    getVoiceSamples().then(setSamples);
  }, []);

  // Reload the dub audio whenever a dub finishes or changes voice.
  const sig = data ? data.project.dubs.map((d) => `${d.language}:${d.status}:${d.voice ?? ""}`).join("|") : "";
  useEffect(() => { setAudioVersion((v) => v + 1); }, [sig]);

  // Keep a copy in this browser while the server still has the files; use it once the project has expired.
  const expiredNow = data?.project.status === "expired";
  const doneLangs = data ? data.project.dubs.filter((d) => d.status === "done").map((d) => d.language) : [];
  const saveState = useLocalSave(id, doneLangs, Boolean(data) && !expiredNow, audioVersion);
  const { copy } = useLocalCopy(id, expiredNow);

  const nameOf = (code) => languages.find((l) => l.code === code)?.name ?? code;

  if (error && !data) {
    return (
      <div className="panel">
        <a href="#/">← All projects</a>
        <p className="error">{error}</p>
      </div>
    );
  }
  if (!data) return <p className="muted">Loading...</p>;

  const { project, segments } = data;
  const expired = project.status === "expired";
  const tabs = project.dubs.filter((d) => d.status !== "skipped").map((d) => ({ code: d.language, name: nameOf(d.language) }));
  const current = tabs.some((t) => t.code === active) ? active : tabs[0]?.code ?? null;
  const canDub = ["ready", "dubbing", "done"].includes(project.status);
  const local = expired && copy ? { video: copy.video, audio: copy.audio[current], srt: copy.srt[current] } : null;
  const dubDone = expired ? Boolean(local?.audio) : project.dubs.find((d) => d.language === current)?.status === "done";
  const mockLangs = new Set(
    project.dubs
      .filter((d) => d.status === "done" && segments.some((s) => s.translations.find((t) => t.language === d.language)?.isMock))
      .map((d) => d.language)
  );

  async function start(langs, voices) {
    setBusy(true);
    setActionError("");
    try {
      await startDubbing(id, langs ?? undefined, voices);
      await reload();
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function onSegmentChanged() {
    await reload();
    setAudioVersion((v) => v + 1);
  }

  return (
    <div className="editor">
      <div className="editor-head">
        <a href="#/">← All projects</a>
        <h2>{project.title}</h2>
        <StatusBadge status={project.status} />
        {!expired && saveState !== "idle" && (
          <span
            className={`badge ${saveState === "saved" ? "badge-done" : saveState === "failed" ? "badge-failed" : "badge-pending"}`}
            title="A copy of the original video, dub audio and subtitles is kept in this browser, so the project still plays if the server clears its files."
          >
            {saveState === "saving" ? "Saving copy" : saveState === "saved" ? "Copy saved on this device" : "Could not save a copy"}
          </span>
        )}
        <span className={`live ${live ? "on" : ""}`}>{live ? "Live" : "Reconnecting..."}</span>
      </div>
      <p className="muted small">
        {project.detectedLanguage ? `Spoken language: ${nameOf(project.detectedLanguage)}` : "Detecting the spoken language..."}
        {project.durationSec ? ` · ${project.durationSec.toFixed(1)} s` : ""}
      </p>

      {(project.status === "failed" || expired) && <p className="error">{project.error}</p>}
      {expired && copy && (
        <p className="panel local-note">
          Playing the copy saved in this browser. Editing and the .mp4 export need the server’s files, so upload the video again to change anything.
        </p>
      )}
      {actionError && <p className="error">{actionError}</p>}
      {(project.status === "uploaded" || project.status === "ingesting") && (
        <p className="panel muted">Transcribing the video. This page updates by itself.</p>
      )}

      {!expired && project.dubs.length > 0 && (
        <DubPanel
          projectId={id}
          dubs={project.dubs}
          nameOf={nameOf}
          canDub={canDub}
          busy={busy}
          mockLangs={mockLangs}
          catalog={catalog}
          choices={choices}
          onChoose={(lang, key) => setChoices((c) => ({ ...c, [lang]: key }))}
          onStart={start}
          samples={samples}
        />
      )}

      {segments.length > 0 && current && (!expired || dubDone) && (
        <PlayerPanel
          projectId={id}
          language={current}
          languageName={nameOf(current)}
          dubDone={dubDone}
          segments={segments}
          durationSec={project.durationSec}
          audioVersion={audioVersion}
          local={local}
        />
      )}

      {segments.length > 0 && (
        <section className="panel">
          <h2>Segments</h2>
          <LanguageTabs languages={tabs} active={current} onChange={setActive} />
          <SegmentList segments={segments} language={current} projectId={id} editable={dubDone && !expired} onChanged={onSegmentChanged} />
        </section>
      )}
    </div>
  );
}