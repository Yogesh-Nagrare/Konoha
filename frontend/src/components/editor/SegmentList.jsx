import { useEffect, useState } from "react";
import QualityBadge from "../common/QualityBadge.jsx";
import { patchSegmentText, renderSegment } from "../../api/projectApi.js";

function fmt(sec) {
  const tenths = Math.round(sec * 10);
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, "0")}`;
}

function qaTitle(qa) {
  if (!qa) return "";
  const match = qa.similarity != null ? `Spoken audio matches the text ${Math.round(qa.similarity * 100)}%` : qa.note || "Timing only";
  return `Overrun ${qa.overrunPct ?? 0}%. ${match}.${qa.backTranscript ? ` Heard: "${qa.backTranscript}"` : ""}`;
}

function Row({ s, language, projectId, editable, onChanged }) {
  const t = s.translations.find((x) => x.language === language);
  const [draft, setDraft] = useState(t?.text ?? "");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => { setDraft(t?.text ?? ""); }, [t?.text]);
  const dirty = draft !== (t?.text ?? "");

  async function run(kind) {
    setBusy(kind);
    setErr("");
    try {
      if (dirty) await patchSegmentText(projectId, s.id, language, draft);
      await renderSegment(projectId, s.id, language, kind === "shorten");
      await onChanged();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  }

  return (
    <tr className={t?.flagged ? "flagged" : ""}>
      <td>{s.idx + 1}</td>
      <td className="nowrap">
        {fmt(s.startSec)}–{fmt(s.endSec)}
        <div className="muted small">{s.slotSec.toFixed(1)}s slot</div>
      </td>
      <td>
        {s.srcText}
        {s.srcIsMock && <span className="pill">mock</span>}
      </td>
      <td>
        {editable ? (
          <>
            <textarea className="seg-edit" rows={2} value={draft} disabled={!!busy} onChange={(e) => setDraft(e.target.value)} />
            <div className="seg-actions">
              <button disabled={!!busy || !draft.trim()} onClick={() => run("save")}>
                {busy === "save" ? "Rendering..." : dirty ? "Save & re-render" : "Re-render"}
              </button>
              <button disabled={!!busy || !draft.trim()} onClick={() => run("shorten")}>
                {busy === "shorten" ? "Shortening..." : "Shorten with AI"}
              </button>
            </div>
          </>
        ) : (
          t?.text || <span className="muted">—</span>
        )}
        {t?.isMock && <span className="pill">mock</span>}
        {t?.flagged && t.flagReason && <div className="error small">{t.flagReason}</div>}
        {t?.status === "failed" && <div className="error small">This segment failed to dub.</div>}
        {err && <div className="error small">{err}</div>}
      </td>
      <td>
        <QualityBadge score={t?.score} flagged={t?.flagged} partial={t?.qa?.partial} title={qaTitle(t?.qa)} />
      </td>
    </tr>
  );
}

export default function SegmentList({ segments, language, projectId, editable, onChanged }) {
  if (!language) return <p className="muted">Pick a language to see its dub.</p>;
  return (
    <>
      <div className="table-wrap">
        <table className="segments">
          <thead>
            <tr><th>#</th><th>Time</th><th>Original</th><th>Dub</th><th>QA</th></tr>
          </thead>
          <tbody>
            {segments.map((s) => (
              <Row key={s.id} s={s} language={language} projectId={projectId} editable={editable} onChanged={onChanged} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">QA score = the worse of timing fit and how closely the spoken audio matches the text. * = timing only. Hover a score for details. Editing unlocks once this language is Done.</p>
    </>
  );
}