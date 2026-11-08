import { videoUrl, exportUrl } from "../api/projectApi.js";

// A copy of finished dubs kept in this browser (IndexedDB), so a project still plays after the
// free server clears its files. Per project: the original video, and per language the dub audio and subtitles.
const DB_NAME = "konoha-local";
const STORE = "files";
const MAX_VIDEO_BYTES = 150 * 1024 * 1024;

function openDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("This browser cannot store files."));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Storage failed")); };
  });
}

const put = (key, blob) => run("readwrite", (s) => s.put(blob, key));
const get = (key) => run("readonly", (s) => s.get(key));
const keysOf = (projectId) => run("readonly", (s) => s.getAllKeys(IDBKeyRange.bound(`${projectId}|`, `${projectId}|\uffff`)));

async function fetchBlob(url, maxBytes = Infinity) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (Number(res.headers.get("content-length")) > maxBytes) throw new Error("File too large to keep in the browser");
  return res.blob();
}

export async function saveCopy(projectId, languages) {
  navigator.storage?.persist?.()?.catch(() => {}); // ask the browser not to evict it
  if (!(await get(`${projectId}|video`))) {
    await put(`${projectId}|video`, await fetchBlob(videoUrl(projectId), MAX_VIDEO_BYTES));
  }
  for (const lang of languages) {
    await put(`${projectId}|audio|${lang}`, await fetchBlob(exportUrl(projectId, lang, "audio")));
    await put(`${projectId}|srt|${lang}`, await fetchBlob(exportUrl(projectId, lang, "srt")));
  }
}

export async function loadCopy(projectId) {
  const keys = await keysOf(projectId);
  if (!keys.includes(`${projectId}|video`)) return null;
  const audio = {};
  const srt = {};
  for (const k of keys) {
    const [, kind, lang] = k.split("|");
    if (kind === "audio") audio[lang] = await get(k);
    else if (kind === "srt") srt[lang] = await get(k);
  }
  return { video: await get(`${projectId}|video`), audio, srt };
}