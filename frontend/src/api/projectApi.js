import { BASE, ApiError, request } from "./http.js";

export const getHealth = () => request("/api/health");
export const getLanguages = () => request("/api/languages");
export const listProjects = () => request("/api/projects");
export const getProject = (id) => request(`/api/projects/${id}`);

export const getVoices = () => request("/api/voices");
export const startDubbing = (id, languages, voices) =>
  request(`/api/projects/${id}/dub`, {
    method: "POST",
    json: { ...(languages ? { languages } : {}), ...(voices ? { voices } : {}) },
  });

export const patchSegmentText = (id, segmentId, language, text) =>
  request(`/api/projects/${id}/segments/${segmentId}/${language}`, { method: "PATCH", json: { text } });

export const renderSegment = (id, segmentId, language, shorten = false) =>
  request(`/api/projects/${id}/segments/${segmentId}/${language}/render`, {
    method: "POST",
    json: { autoShorten: shorten, forceShorten: shorten },
  });

export const videoUrl = (id) => `${BASE}/api/projects/${id}/video`;

export const exportUrl = (id, language, kind) => `${BASE}/api/projects/${id}/exports/${language}/${kind}`;

// XMLHttpRequest, not fetch: fetch can't report upload progress.
export function createProject({ file, title, sourceLanguage, targetLanguages }, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("title", title);
    form.append("sourceLanguage", sourceLanguage);
    form.append("targetLanguages", JSON.stringify(targetLanguages));
    form.append("video", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${BASE}/api/projects`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let body = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* ignore */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else reject(new ApiError(body.error || `Upload failed (${xhr.status})`, xhr.status));
    };
    xhr.onerror = () => reject(new ApiError("Could not reach the server. Free hosting sleeps when idle, so try again in a minute."));
    xhr.send(form);
  });
}
export const GNANI_PLAYGROUND = "https://app.gnani.ai/voice/text-to-speech";
export const sampleUrl = (file) => `${import.meta.env.BASE_URL}voice-samples/${file}`;

// Missing manifest (no samples generated yet) is fine: the picker just shows no ▶ buttons.
export async function getVoiceSamples() {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}voice-samples/manifest.json`);
    if (!res.ok) return {};
    const data = await res.json();
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}