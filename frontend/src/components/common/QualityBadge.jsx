// score is 0 to 1. A trailing * means timing only (no back-transcription happened).
export default function QualityBadge({ score, flagged, partial, title }) {
  if (score == null) return <span className="qa qa-none" title="Not scored yet">—</span>;
  const pct = Math.round(score * 100);
  const level = flagged ? "bad" : pct >= 85 ? "ok" : "warn";
  return (
    <span className={`qa qa-${level}`} title={title}>
      {pct}%{partial ? "*" : ""}
    </span>
  );
}