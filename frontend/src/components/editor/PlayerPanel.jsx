// // import { useEffect, useRef, useState } from "react";
// // import { exportUrl, videoUrl } from "../../api/projectApi.js";

// // const HAS_MP3 = false; // set to true once the server can export .mp3

// // // Splits a long line into short subtitle chunks and returns the one for this moment.
// // // The segment's time is shared between chunks in proportion to their length.
// // function subtitleAt(text, start, end, time, maxChars = 38) {
// //   const words = (text || "").split(/\s+/).filter(Boolean);
// //   if (!words.length) return "";
// //   const chunks = [];
// //   let cur = "";
// //   for (const w of words) {
// //     if (cur && cur.length + 1 + w.length > maxChars) { chunks.push(cur); cur = w; }
// //     else cur = cur ? `${cur} ${w}` : w;
// //   }
// //   if (cur) chunks.push(cur);
// //   if (chunks.length === 1) return chunks[0];
// //   const total = chunks.reduce((n, c) => n + c.length, 0);
// //   const span = Math.max(0.01, end - start);
// //   const target = Math.min(0.999, Math.max(0, (time - start) / span)) * total;
// //   let acc = 0;
// //   for (const c of chunks) { acc += c.length; if (target < acc) return c; }
// //   return chunks[chunks.length - 1];
// // }

// // // The left video is the master: its controls drive the dubbed picture and the dub audio on the right.
// // export default function PlayerPanel({ projectId, language, languageName, dubDone, segments, durationSec, audioVersion = 0 }) {
// //   const origRef = useRef(null);
// //   const dubVideoRef = useRef(null);
// //   const audioRef = useRef(null);
// //   const [time, setTime] = useState(0);
// //   const [listen, setListen] = useState(dubDone ? "dub" : "original");
// //   const [played, setPlayed] = useState(false); // has the user pressed play since the dub became available?
// //   const nudge = dubDone && !played;

// //   useEffect(() => { setListen(dubDone ? "dub" : "original"); setPlayed(false); }, [dubDone, language]);
// //   useEffect(() => {
// //     if (origRef.current) origRef.current.muted = listen === "dub";
// //     if (audioRef.current) audioRef.current.muted = listen !== "dub";
// //   }, [listen, dubDone, language, audioVersion]);

// //   const total = durationSec || segments.at(-1)?.endSec || 1;
// //   const active = segments.find((s) => time >= s.startSec && time < s.endSec);
// //   const dubFull = active?.translations.find((x) => x.language === language)?.text || "";
// //   const origSub = active ? subtitleAt(active.srcText, active.startSec, active.endSec, time) : "";
// //   const dubSub = active ? subtitleAt(dubFull, active.startSec, active.endSec, time) : "";

// //   const followers = () => [dubVideoRef.current, audioRef.current].filter(Boolean);
// //   function syncAll() {
// //     const m = origRef.current;
// //     if (!m) return;
// //     followers().forEach((f) => { f.currentTime = m.currentTime; f.playbackRate = m.playbackRate; });
// //   }
// //   // the dubbed window loads late or after a language change: catch it up so it shows the right frame
// //   useEffect(() => { syncAll(); }, [dubDone, language, audioVersion]); // eslint-disable-line react-hooks/exhaustive-deps

// //   function onPlay() { setPlayed(true); syncAll(); followers().forEach((f) => f.play().catch(() => {})); }
// //   const onPause = () => followers().forEach((f) => f.pause());
// //   function onTimeUpdate() {
// //     const m = origRef.current;
// //     setTime(m.currentTime);
// //     followers().forEach((f) => {
// //       if (Math.abs(f.currentTime - m.currentTime) > 0.3) f.currentTime = m.currentTime;
// //       if (!m.paused && f.paused && !f.ended) f.play().catch(() => {}); // a follower that failed to start gets another try
// //     });
// //   }
// //   function onAudioLoaded() { // after a re-render the audio element is new: catch it up
// //     const m = origRef.current;
// //     if (!m || !audioRef.current) return;
// //     audioRef.current.currentTime = m.currentTime;
// //     if (!m.paused) audioRef.current.play().catch(() => {});
// //   }

// //   return (
// //     <section className="panel">
// //       <div className="row">
// //         <h2>Preview</h2>
// //         {dubDone && (
// //           <>
// //             {nudge && <span className="nudge-hint">Your dub is ready. Press play to hear it</span>}
// //             <div className={`seg-toggle${nudge ? " nudge" : ""}`} role="group" aria-label="Audio to hear">
// //               <button className={listen === "original" ? "on" : ""} onClick={() => { setListen("original"); setPlayed(true); }}>Hear original</button>
// //               <button className={`${listen === "dub" ? "on" : ""}${nudge ? " nudge" : ""}`} onClick={() => { setListen("dub"); setPlayed(true); }}>Hear dub</button>
// //             </div>
// //           </>
// //         )}
// //       </div>

// //       <div className="players">
// //         <figure className="pane">
// //           <figcaption>Original <span className="muted small">· these controls play both</span></figcaption>
// //           <div className="player">
// //             <video
// //               ref={origRef}
// //               src={videoUrl(projectId)}
// //               controls
// //               playsInline
// //               onPlay={onPlay}
// //               onPause={onPause}
// //               onEnded={onPause}
// //               onSeeked={syncAll}
// //               onRateChange={syncAll}
// //               onTimeUpdate={onTimeUpdate}
// //               onLoadedData={syncAll}
// //             />
// //             {origSub && <div className="subtitle">{origSub}</div>}
// //           </div>
// //         </figure>

// //         <figure className="pane">
// //           <figcaption>Dubbed · {languageName}</figcaption>
// //           {dubDone ? (
// //             <div className="player">
// //               <video ref={dubVideoRef} src={videoUrl(projectId)} muted playsInline preload="auto" onLoadedData={syncAll} />
// //               <audio
// //                 key={`${language}-${audioVersion}`}
// //                 ref={audioRef}
// //                 src={`${exportUrl(projectId, language, "audio")}?v=${audioVersion}`}
// //                 preload="auto"
// //                 onLoadedData={onAudioLoaded}
// //               />
// //               {dubSub && <div className="subtitle">{dubSub}</div>}
// //             </div>
// //           ) : (
// //             <div className="player placeholder">Dub this language to see and hear it here.</div>
// //           )}
// //         </figure>
// //       </div>

// //       <div className="timeline" title="Click a block to jump there">
// //         {segments.map((s) => {
// //           const t = s.translations.find((x) => x.language === language);
// //           const cls = ["block", t?.flagged ? "bad" : "", active?.id === s.id ? "on" : ""].join(" ");
// //           return (
// //             <button
// //               key={s.id}
// //               className={cls}
// //               style={{ left: `${(s.startSec / total) * 100}%`, width: `${Math.max(0.8, ((s.endSec - s.startSec) / total) * 100)}%` }}
// //               onClick={() => { if (origRef.current) origRef.current.currentTime = s.startSec; }}
// //               aria-label={`Segment ${s.idx + 1}`}
// //             />
// //           );
// //         })}
// //         <div className="playhead" style={{ left: `${Math.min(100, (time / total) * 100)}%` }} />
// //       </div>

// //       {dubDone && (
// //         <div className="dl-bar">
// //           <span className="dl-label">Download the {languageName} dub</span>
// //           <a className="btn-link main" href={exportUrl(projectId, language, "video")} title="Built on first download, so it can take a few seconds">Video (.mp4)</a>
// //           {HAS_MP3 && <a className="btn-link" href={exportUrl(projectId, language, "mp3")}>Audio (.mp3)</a>}
// //           <a className="btn-link" href={exportUrl(projectId, language, "audio")}>Audio (.wav)</a>
// //           <a className="btn-link" href={exportUrl(projectId, language, "srt")}>Subtitles (.srt)</a>
// //         </div>
// //       )}
// //     </section>
// //   );
// // }

// import { useEffect, useRef, useState } from "react";
// import { exportUrl, videoUrl } from "../../api/projectApi.js";

// const HAS_MP3 = false; // set to true once the server can export .mp3

// // Splits a long line into short subtitle chunks and returns the one for this moment.
// // The segment's time is shared between chunks in proportion to their length.
// function subtitleAt(text, start, end, time, maxChars = 38) {
//   const words = (text || "").split(/\s+/).filter(Boolean);
//   if (!words.length) return "";
//   const chunks = [];
//   let cur = "";
//   for (const w of words) {
//     if (cur && cur.length + 1 + w.length > maxChars) { chunks.push(cur); cur = w; }
//     else cur = cur ? `${cur} ${w}` : w;
//   }
//   if (cur) chunks.push(cur);
//   if (chunks.length === 1) return chunks[0];
//   const total = chunks.reduce((n, c) => n + c.length, 0);
//   const span = Math.max(0.01, end - start);
//   const target = Math.min(0.999, Math.max(0, (time - start) / span)) * total;
//   let acc = 0;
//   for (const c of chunks) { acc += c.length; if (target < acc) return c; }
//   return chunks[chunks.length - 1];
// }

// const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// // The left video is the master clock. The dubbed picture and the dub audio follow it.
// // Whichever window you are hearing expands; the other one shrinks and is muted.
// export default function PlayerPanel({ projectId, language, languageName, dubDone, segments, durationSec, audioVersion = 0 }) {
//   const origRef = useRef(null);
//   const dubVideoRef = useRef(null);
//   const audioRef = useRef(null);
//   const [time, setTime] = useState(0);
//   const [playing, setPlaying] = useState(false);
//   const [listen, setListen] = useState(dubDone ? "dub" : "original");
//   const [played, setPlayed] = useState(false); // has the user pressed play since the dub became available?
//   const nudge = dubDone && !played;

//   useEffect(() => { setListen(dubDone ? "dub" : "original"); setPlayed(false); }, [dubDone, language]);
//   useEffect(() => {
//     if (origRef.current) origRef.current.muted = listen === "dub";
//     if (audioRef.current) audioRef.current.muted = listen !== "dub";
//   }, [listen, dubDone, language, audioVersion]);

//   const total = durationSec || segments.at(-1)?.endSec || 1;
//   const active = segments.find((s) => time >= s.startSec && time < s.endSec);
//   const dubFull = active?.translations.find((x) => x.language === language)?.text || "";
//   const origSub = active ? subtitleAt(active.srcText, active.startSec, active.endSec, time) : "";
//   const dubSub = active ? subtitleAt(dubFull, active.startSec, active.endSec, time) : "";

//   const followers = () => [dubVideoRef.current, audioRef.current].filter(Boolean);
//   function syncAll() {
//     const m = origRef.current;
//     if (!m) return;
//     followers().forEach((f) => { f.currentTime = m.currentTime; f.playbackRate = m.playbackRate; });
//   }
//   // the dubbed window loads late or after a language change: catch it up so it shows the right frame
//   useEffect(() => { syncAll(); }, [dubDone, language, audioVersion]); // eslint-disable-line react-hooks/exhaustive-deps

//   function choose(which) { setListen(which); setPlayed(true); }
//   function togglePlay() {
//     const m = origRef.current;
//     if (!m) return;
//     if (m.paused) m.play().catch(() => {}); else m.pause();
//   }
//   function seek(t) {
//     const m = origRef.current;
//     if (!m) return;
//     m.currentTime = t;
//     setTime(t);
//   }
//   function onPlay() { setPlaying(true); setPlayed(true); syncAll(); followers().forEach((f) => f.play().catch(() => {})); }
//   function onPause() { setPlaying(false); followers().forEach((f) => f.pause()); }
//   function onTimeUpdate() {
//     const m = origRef.current;
//     setTime(m.currentTime);
//     followers().forEach((f) => {
//       if (Math.abs(f.currentTime - m.currentTime) > 0.3) f.currentTime = m.currentTime;
//       if (!m.paused && f.paused && !f.ended) f.play().catch(() => {}); // a follower that failed to start gets another try
//     });
//   }
//   function onAudioLoaded() { // after a re-render the audio element is new: catch it up
//     const m = origRef.current;
//     if (!m || !audioRef.current) return;
//     audioRef.current.currentTime = m.currentTime;
//     if (!m.paused) audioRef.current.play().catch(() => {});
//   }

//   const dubOn = dubDone && listen === "dub";
//   const origOn = !dubOn;

//   return (
//     <section className="panel">
//       <div className="row">
//         <h2>Preview</h2>
//         {dubDone && (
//           <>
//             {nudge && <span className="nudge-hint">Your dub is ready. Press play to hear it</span>}
//             <div className={`seg-toggle${nudge ? " nudge" : ""}`} role="group" aria-label="Audio to hear">
//               <button aria-pressed={listen === "original"} className={listen === "original" ? "on" : ""} onClick={() => choose("original")}>Hear original</button>
//               <button aria-pressed={listen === "dub"} className={`${listen === "dub" ? "on" : ""}${nudge ? " nudge" : ""}`} onClick={() => choose("dub")}>Hear dub</button>
//             </div>
//           </>
//         )}
//       </div>

//       <div className={`players${dubDone ? ` focus-${listen}` : ""}`}>
//         <figure
//           className={`pane${dubDone && !origOn ? " off" : ""}`}
//           onClick={() => { if (dubDone && !origOn) choose("original"); }}
//           title={dubDone && !origOn ? "Click to hear the original" : undefined}
//         >
//           <figcaption>Original{origOn && <span className="hearing">Hearing</span>}</figcaption>
//           <div className="player">
//             <video
//               ref={origRef}
//               src={videoUrl(projectId)}
//               playsInline
//               onPlay={onPlay}
//               onPause={onPause}
//               onEnded={onPause}
//               onSeeked={syncAll}
//               onRateChange={syncAll}
//               onTimeUpdate={onTimeUpdate}
//               onLoadedData={syncAll}
//             />
//             {origSub && <div className="subtitle">{origSub}</div>}
//           </div>
//         </figure>

//         <figure
//           className={`pane${dubDone && !dubOn ? " off" : ""}`}
//           onClick={() => { if (dubDone && !dubOn) choose("dub"); }}
//           title={dubDone && !dubOn ? "Click to hear the dub" : undefined}
//         >
//           <figcaption>Dubbed · {languageName}{dubOn && <span className="hearing">Hearing</span>}</figcaption>
//           {dubDone ? (
//             <div className="player">
//               <video ref={dubVideoRef} src={videoUrl(projectId)} muted playsInline preload="auto" onLoadedData={syncAll} />
//               <audio
//                 key={`${language}-${audioVersion}`}
//                 ref={audioRef}
//                 src={`${exportUrl(projectId, language, "audio")}?v=${audioVersion}`}
//                 preload="auto"
//                 onLoadedData={onAudioLoaded}
//               />
//               {dubSub && <div className="subtitle">{dubSub}</div>}
//             </div>
//           ) : (
//             <div className="player placeholder">Dub this language to see and hear it here.</div>
//           )}
//         </figure>
//       </div>

//       <div className="ctl">
//         <button type="button" className="ctl-play" onClick={togglePlay}>{playing ? "Pause" : "Play"}</button>
//         <input
//           type="range"
//           className="ctl-range"
//           min="0"
//           max={total}
//           step="0.05"
//           value={Math.min(time, total)}
//           onChange={(e) => seek(Number(e.target.value))}
//           aria-label="Seek"
//         />
//         <span className="ctl-time">{clock(time)} / {clock(total)}</span>
//       </div>

//       <div className="timeline" title="Click a block to jump there">
//         {segments.map((s) => {
//           const t = s.translations.find((x) => x.language === language);
//           const cls = ["block", t?.flagged ? "bad" : "", active?.id === s.id ? "on" : ""].join(" ");
//           return (
//             <button
//               key={s.id}
//               className={cls}
//               style={{ left: `${(s.startSec / total) * 100}%`, width: `${Math.max(0.8, ((s.endSec - s.startSec) / total) * 100)}%` }}
//               onClick={() => seek(s.startSec)}
//               aria-label={`Segment ${s.idx + 1}`}
//             />
//           );
//         })}
//         <div className="playhead" style={{ left: `${Math.min(100, (time / total) * 100)}%` }} />
//       </div>

//       {dubDone && (
//         <div className="dl-bar">
//           <span className="dl-label">Download the {languageName} dub</span>
//           <a className="btn-link main" href={exportUrl(projectId, language, "video")} title="Built on first download, so it can take a few seconds">Video (.mp4)</a>
//           {HAS_MP3 && <a className="btn-link" href={exportUrl(projectId, language, "mp3")}>Audio (.mp3)</a>}
//           <a className="btn-link" href={exportUrl(projectId, language, "audio")}>Audio (.wav)</a>
//           <a className="btn-link" href={exportUrl(projectId, language, "srt")}>Subtitles (.srt)</a>
//         </div>
//       )}
//     </section>
//   );
// }

import { useEffect, useRef, useState } from "react";
import { exportUrl, videoUrl } from "../../api/projectApi.js";

const HAS_MP3 = false; // set to true once the server can export .mp3

// Splits a long line into short subtitle chunks and returns the one for this moment.
// The segment's time is shared between chunks in proportion to their length.
function subtitleAt(text, start, end, time, maxChars = 38) {
  const words = (text || "").split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const chunks = [];
  let cur = "";
  for (const w of words) {
    if (cur && cur.length + 1 + w.length > maxChars) { chunks.push(cur); cur = w; }
    else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) chunks.push(cur);
  if (chunks.length === 1) return chunks[0];
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const span = Math.max(0.01, end - start);
  const target = Math.min(0.999, Math.max(0, (time - start) / span)) * total;
  let acc = 0;
  for (const c of chunks) { acc += c.length; if (target < acc) return c; }
  return chunks[chunks.length - 1];
}

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// The left video is the master clock. The dubbed picture and the dub audio follow it.
// Whichever window you are hearing expands; the other one shrinks and is muted.
// `local` (optional) = { video, audio, srt } object URLs from the copy kept in this browser.
export default function PlayerPanel({ projectId, language, languageName, dubDone, segments, durationSec, audioVersion = 0, local = null }) {
  const origRef = useRef(null);
  const dubVideoRef = useRef(null);
  const audioRef = useRef(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [listen, setListen] = useState(dubDone ? "dub" : "original");
  const [played, setPlayed] = useState(false); // has the user pressed play since the dub became available?
  const nudge = dubDone && !played;

  const videoSrc = local ? local.video : videoUrl(projectId);
  const audioSrc = local ? local.audio : `${exportUrl(projectId, language, "audio")}?v=${audioVersion}`;

  useEffect(() => { setListen(dubDone ? "dub" : "original"); setPlayed(false); }, [dubDone, language]);
  useEffect(() => {
    if (origRef.current) origRef.current.muted = listen === "dub";
    if (audioRef.current) audioRef.current.muted = listen !== "dub";
  }, [listen, dubDone, language, audioVersion]);

  const total = durationSec || segments.at(-1)?.endSec || 1;
  const active = segments.find((s) => time >= s.startSec && time < s.endSec);
  const dubFull = active?.translations.find((x) => x.language === language)?.text || "";
  const origSub = active ? subtitleAt(active.srcText, active.startSec, active.endSec, time) : "";
  const dubSub = active ? subtitleAt(dubFull, active.startSec, active.endSec, time) : "";

  const followers = () => [dubVideoRef.current, audioRef.current].filter(Boolean);
  function syncAll() {
    const m = origRef.current;
    if (!m) return;
    followers().forEach((f) => { f.currentTime = m.currentTime; f.playbackRate = m.playbackRate; });
  }
  // the dubbed window loads late or after a language change: catch it up so it shows the right frame
  useEffect(() => { syncAll(); }, [dubDone, language, audioVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(which) { setListen(which); setPlayed(true); }
  function togglePlay() {
    const m = origRef.current;
    if (!m) return;
    if (m.paused) m.play().catch(() => {}); else m.pause();
  }
  function seek(t) {
    const m = origRef.current;
    if (!m) return;
    m.currentTime = t;
    setTime(t);
  }
  function onPlay() { setPlaying(true); setPlayed(true); syncAll(); followers().forEach((f) => f.play().catch(() => {})); }
  function onPause() { setPlaying(false); followers().forEach((f) => f.pause()); }
  function onTimeUpdate() {
    const m = origRef.current;
    setTime(m.currentTime);
    followers().forEach((f) => {
      if (Math.abs(f.currentTime - m.currentTime) > 0.3) f.currentTime = m.currentTime;
      if (!m.paused && f.paused && !f.ended) f.play().catch(() => {}); // a follower that failed to start gets another try
    });
  }
  function onAudioLoaded() { // after a re-render the audio element is new: catch it up
    const m = origRef.current;
    if (!m || !audioRef.current) return;
    audioRef.current.currentTime = m.currentTime;
    if (!m.paused) audioRef.current.play().catch(() => {});
  }

  const dubOn = dubDone && listen === "dub";
  const origOn = !dubOn;

  return (
    <section className="panel">
      <div className="row">
        <h2>Preview</h2>
        {dubDone && (
          <>
            {nudge && <span className="nudge-hint">Your dub is ready. Press play to hear it</span>}
            <div className={`seg-toggle${nudge ? " nudge" : ""}`} role="group" aria-label="Audio to hear">
              <button aria-pressed={listen === "original"} className={listen === "original" ? "on" : ""} onClick={() => choose("original")}>Hear original</button>
              <button aria-pressed={listen === "dub"} className={`${listen === "dub" ? "on" : ""}${nudge ? " nudge" : ""}`} onClick={() => choose("dub")}>Hear dub</button>
            </div>
          </>
        )}
      </div>

      <div className={`players${dubDone ? ` focus-${listen}` : ""}`}>
        <figure
          className={`pane${dubDone && !origOn ? " off" : ""}`}
          onClick={() => { if (dubDone && !origOn) choose("original"); }}
          title={dubDone && !origOn ? "Click to hear the original" : undefined}
        >
          <figcaption>Original{origOn && <span className="hearing">Hearing</span>}</figcaption>
          <div className="player">
            <video
              ref={origRef}
              src={videoSrc}
              playsInline
              onPlay={onPlay}
              onPause={onPause}
              onEnded={onPause}
              onSeeked={syncAll}
              onRateChange={syncAll}
              onTimeUpdate={onTimeUpdate}
              onLoadedData={syncAll}
            />
            {origSub && <div className="subtitle">{origSub}</div>}
          </div>
        </figure>

        <figure
          className={`pane${dubDone && !dubOn ? " off" : ""}`}
          onClick={() => { if (dubDone && !dubOn) choose("dub"); }}
          title={dubDone && !dubOn ? "Click to hear the dub" : undefined}
        >
          <figcaption>Dubbed · {languageName}{dubOn && <span className="hearing">Hearing</span>}</figcaption>
          {dubDone ? (
            <div className="player">
              <video ref={dubVideoRef} src={videoSrc} muted playsInline preload="auto" onLoadedData={syncAll} />
              <audio
                key={`${language}-${audioVersion}`}
                ref={audioRef}
                src={audioSrc}
                preload="auto"
                onLoadedData={onAudioLoaded}
              />
              {dubSub && <div className="subtitle">{dubSub}</div>}
            </div>
          ) : (
            <div className="player placeholder">Dub this language to see and hear it here.</div>
          )}
        </figure>
      </div>

      <div className="ctl">
        <button type="button" className="ctl-play" onClick={togglePlay}>{playing ? "Pause" : "Play"}</button>
        <input
          type="range"
          className="ctl-range"
          min="0"
          max={total}
          step="0.05"
          value={Math.min(time, total)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Seek"
        />
        <span className="ctl-time">{clock(time)} / {clock(total)}</span>
      </div>

      <div className="timeline" title="Click a block to jump there">
        {segments.map((s) => {
          const t = s.translations.find((x) => x.language === language);
          const cls = ["block", t?.flagged ? "bad" : "", active?.id === s.id ? "on" : ""].join(" ");
          return (
            <button
              key={s.id}
              className={cls}
              style={{ left: `${(s.startSec / total) * 100}%`, width: `${Math.max(0.8, ((s.endSec - s.startSec) / total) * 100)}%` }}
              onClick={() => seek(s.startSec)}
              aria-label={`Segment ${s.idx + 1}`}
            />
          );
        })}
        <div className="playhead" style={{ left: `${Math.min(100, (time / total) * 100)}%` }} />
      </div>

      {dubDone && (
        <div className="dl-bar">
          {local ? (
            <>
              <span className="dl-label">Saved copy of the {languageName} dub</span>
              <a className="btn-link main" href={local.audio} download={`dub-${language}.wav`}>Audio (.wav)</a>
              {local.srt && <a className="btn-link" href={local.srt} download={`dub-${language}.srt`}>Subtitles (.srt)</a>}
              <span className="muted small">The .mp4 can only be built while the server still has the files.</span>
            </>
          ) : (
            <>
              <span className="dl-label">Download the {languageName} dub</span>
              <a className="btn-link main" href={exportUrl(projectId, language, "video")} title="Built on first download, so it can take a few seconds">Video (.mp4)</a>
              {HAS_MP3 && <a className="btn-link" href={exportUrl(projectId, language, "mp3")}>Audio (.mp3)</a>}
              <a className="btn-link" href={exportUrl(projectId, language, "audio")}>Audio (.wav)</a>
              <a className="btn-link" href={exportUrl(projectId, language, "srt")}>Subtitles (.srt)</a>
            </>
          )}
        </div>
      )}
    </section>
  );
}