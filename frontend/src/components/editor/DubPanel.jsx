import { exportUrl, GNANI_PLAYGROUND, sampleUrl } from "../../api/projectApi.js";
import useSamplePlayer from "../../hooks/useSamplePlayer.js";
import StatusBadge from "../common/StatusBadge.jsx";
import Select from "../common/Select.jsx";
import { pickSample } from "../../lib/pickSample.js";

const nameOfKey = (options, key) => options.find((o) => o.key === key)?.name ?? "";

function VoiceSelect({ language, languageName, nameOf, options, value, defaultKey, disabled, onChange, samples, player }) {
  if (!options.length) return null;
  const sampleOf = (o) => {
    const s = pickSample(samples, o.key, language);
    return s ? { ...s, url: sampleUrl(s.file) } : null;
  };
  const selected = options.find((o) => o.key === value);
  const selectedSample = selected ? sampleOf(selected) : null;
  const own = options.filter((o) => o.model === "timbre-v2.5");
  const multi = options.filter((o) => o.model === "timbre-v3.0");
  const label = (o) => `${o.name} · ${o.gender}${o.key === defaultKey ? " (default)" : ""}${sampleOf(o) ? " ♪" : ""}`;
  const withSample = options.filter((o) => sampleOf(o)).length;
  const borrowed = [...new Set(options.map(sampleOf).filter((s) => s && !s.exact).map((s) => s.language))];

  return (
    <div className="voice-block">
      <div className="voice-pick">
        <span className="muted small">Voice</span>
        <select value={value} disabled={disabled} onChange={(e) => onChange(language, e.target.value)}>
          <optgroup label={`${languageName} voices (Timbre v2.5)`}>
            {own.map((o) => <option key={o.key} value={o.key}>{label(o)}</option>)}
          </optgroup>
          <optgroup label="Multilingual voices (Timbre v3.0)">
            {multi.map((o) => <option key={o.key} value={o.key}>{label(o)}</option>)}
          </optgroup>
        </select>
        <button
          type="button"
          className="mini"
          disabled={!selectedSample}
          onClick={() => player.toggle(selectedSample.url)}
          title={
            !selectedSample
              ? "No recorded sample for this voice yet"
              : selectedSample.exact
                ? "Play a short sample of this voice"
                : `Plays a ${nameOf(selectedSample.language)} sample of this voice`
          }
        >
          {selectedSample && player.playing === selectedSample.url ? "■ Stop" : "▶ Hear"}
        </button>
      </div>

      <details className="voice-list">
        <summary>Hear and compare all {options.length} voices</summary>
        <ul>
          {options.map((o) => {
            const s = sampleOf(o);
            const isSelected = o.key === value;
            return (
              <li key={o.key} className={isSelected ? "on" : ""}>
                <button
                  type="button"
                  className="mini"
                  disabled={!s}
                  onClick={() => player.toggle(s.url)}
                  title={!s ? "No sample yet" : s.exact ? "Play sample" : `Plays a ${nameOf(s.language)} sample of this voice`}
                >
                  {s && player.playing === s.url ? "■" : "▶"}
                </button>
                <span className="vname">{o.name}</span>
                <span className="muted small">
                  {o.gender} · {o.modelLabel}
                  {s && !s.exact ? ` · sample in ${nameOf(s.language)}` : ""}
                  {!s ? " · no sample yet" : ""}
                </span>
                <button type="button" className="mini ghost" disabled={disabled || isSelected} onClick={() => onChange(language, o.key)}>
                  {isSelected ? "Selected" : "Use"}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="muted small">
          {withSample} of {options.length} voices have a recorded sample (♪).
          {borrowed.length > 0 &&
            ` Multilingual voices are played in ${borrowed.map(nameOf).join(", ")}, where their sample was recorded: the voice carries over, but its accent in ${languageName} may differ.`}{" "}
          To try any voice on your own text, use{" "}
          <a href={GNANI_PLAYGROUND} target="_blank" rel="noreferrer">Gnani's playground</a>.
        </p>
      </details>
    </div>
  );
}

export default function DubPanel({
  projectId, dubs, nameOf, canDub, busy, mockLangs = new Set(), catalog = {}, choices = {}, samples = {}, onChoose, onStart,
}) {
  const player = useSamplePlayer();
  const startable = dubs.filter((d) => d.status === "pending" || d.status === "failed");
  const optionsOf = (lang) => catalog[lang]?.voices ?? [];
  const defaultOf = (lang) => catalog[lang]?.default ?? "";
  const currentOf = (d) => d.voice ?? defaultOf(d.language); // the voice this dub uses (or will use)
  const pickedOf = (d) => choices[d.language] ?? currentOf(d);
  const voicesOf = (list) => Object.fromEntries(list.map((d) => [d.language, pickedOf(d)]).filter(([, k]) => k));

  return (
    <section className="panel">
      <div className="row">
        <h2>Dubs</h2>
        {startable.length > 1 && (
          <button disabled={!canDub || busy} onClick={() => onStart(null, voicesOf(startable))}>Dub all</button>
        )}
      </div>
      <ul className="dub-list">
        {dubs.map((d) => {
          const options = optionsOf(d.language);
          const changed = d.status === "done" && pickedOf(d) !== currentOf(d);
          const working = d.status === "queued" || d.status === "running";
          return (
            <li key={d.language} className="dub">
              <div className="dub-head">
                <strong>{nameOf(d.language)}</strong>
                <StatusBadge status={d.status} />
              </div>

              {d.status !== "skipped" && (
                <VoiceSelect
                  language={d.language}
                  languageName={nameOf(d.language)}
                  options={options}
                  value={pickedOf(d)}
                  defaultKey={defaultOf(d.language)}
                  disabled={busy || working}
                  onChange={onChoose}
                  samples={samples}
                  player={player}
                  nameOf={nameOf}
                />
              )}

              {working && (
                <div className="progress">
                  <div className="progress-bar" style={{ width: `${d.progress}%` }} />
                  <span>{d.status === "queued" ? "Waiting for the worker" : `${d.progress}%`}</span>
                </div>
              )}
              {d.status === "failed" && d.error && <p className="error small">{d.error}</p>}

              {d.status === "done" && (
                <>
                  <div className="links">
                    {d.avgScore != null && <span className="muted small">Average QA {Math.round(d.avgScore * 100)}%</span>}
                    <a className="btn-link" href={exportUrl(projectId, d.language, "audio")}>Audio (.wav)</a>
                    <a className="btn-link" href={exportUrl(projectId, d.language, "srt")}>Subtitles (.srt)</a>
                    <a className="btn-link" href={exportUrl(projectId, d.language, "video")}>Video (.mp4)</a>
                    {changed && (
                      <button disabled={!canDub || busy} onClick={() => onStart([d.language], voicesOf([d]))}
                        title="Speak the same lines again with the selected voice. Lines are not translated again.">
                        Re-dub with {nameOfKey(options, pickedOf(d))}
                      </button>
                    )}
                    {!changed && mockLangs.has(d.language) && (
                      <button disabled={!canDub || busy} onClick={() => onStart([d.language], voicesOf([d]))}
                        title="Redo the segments that came from mock providers, using the providers currently switched on">
                        Re-dub (replace mock output)
                      </button>
                    )}
                  </div>
                  <p className="muted small">
                    Subtitles are in the .srt file. In a desktop player, drag the .srt onto the playing video (VLC does this).
                  </p>
                </>
              )}

              {(d.status === "pending" || d.status === "failed") && (
                <button disabled={!canDub || busy} onClick={() => onStart([d.language], voicesOf([d]))}>
                  {d.status === "failed" ? "Retry" : "Start dubbing"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}