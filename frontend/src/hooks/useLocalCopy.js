import { useEffect, useRef, useState } from "react";
import { saveCopy, loadCopy } from "../utils/localCopy.js";

// Keeps a copy of finished dubs in this browser. Saves are serialized and debounced.
export function useLocalSave(projectId, languages, enabled, version) {
  const [state, setState] = useState("idle"); // idle | saving | saved | failed
  const chain = useRef(Promise.resolve());
  const key = languages.join(",");
  useEffect(() => {
    if (!enabled || !languages.length) return;
    const t = setTimeout(() => {
      setState("saving");
      chain.current = chain.current
        .then(() => saveCopy(projectId, languages))
        .then(() => setState("saved"))
        .catch(() => setState("failed"));
    }, 2000);
    return () => clearTimeout(t);
  }, [projectId, key, enabled, version]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

const mapValues = (obj, fn) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fn(v)]));

// When a project has expired on the server, loads the copy kept in this browser as playable URLs.
export function useLocalCopy(projectId, enabled) {
  const [copy, setCopy] = useState(null); // { video, audio: { lang: url }, srt: { lang: url } }
  useEffect(() => {
    if (!enabled) { setCopy(null); return; }
    let dead = false;
    const urls = [];
    const make = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
    loadCopy(projectId)
      .then((c) => { if (!dead && c) setCopy({ video: make(c.video), audio: mapValues(c.audio, make), srt: mapValues(c.srt, make) }); })
      .catch(() => {});
    return () => { dead = true; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [projectId, enabled]);
  return { copy };
}