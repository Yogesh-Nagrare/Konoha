import { useCallback, useEffect, useRef, useState } from "react";
import { BASE } from "../api/http.js";
import { getProject } from "../api/projectApi.js";

// Loads a project and keeps it fresh from the server's live events.
// Any event triggers a refetch, at most once a second, always ending with one final fetch after a burst.
export default function useProject(id) {
  const [data, setData] = useState(null); // { project, segments }
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);
  const timer = useRef(null);
  const last = useRef(0);

  const load = useCallback(async () => {
    try {
      setData(await getProject(id));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, [id]);

  const scheduleLoad = useCallback(() => {
    if (timer.current) return;
    const wait = Math.max(0, 1000 - (Date.now() - last.current));
    timer.current = setTimeout(() => {
      timer.current = null;
      last.current = Date.now();
      load();
    }, wait);
  }, [load]);

  useEffect(() => {
    setData(null);
    load();
    const es = new EventSource(`${BASE}/api/projects/${id}/events`);
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false); // EventSource reconnects on its own
    es.onmessage = scheduleLoad;
    return () => {
      es.close();
      clearTimeout(timer.current);
      timer.current = null;
    };
  }, [id, load, scheduleLoad]);

  return { data, error, live, reload: load };
}