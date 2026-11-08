const LABELS = {
  uploaded: "Uploaded",
  ingesting: "Transcribing",
  ready: "Ready to dub",
  dubbing: "Dubbing",
  done: "Done",
  failed: "Failed",
  queued: "Queued",
  running: "Running",
  skipped: "Skipped",
  pending: "Not started",
  expired: "Expired",
};

export default function StatusBadge({ status }) {
  return <span className={`badge badge-${status}`}>{LABELS[status] ?? status}</span>;
}