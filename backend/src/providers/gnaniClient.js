import env from "../config/env.js";

export class GnaniError extends Error {
  constructor(message, status = 0, body = "") {
    super(message);
    this.name = "GnaniError";
    this.status = status;
    this.body = body;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const backoff = (attempt) => 1000 * 2 ** attempt; // 1s, 2s, 4s
const RETRYABLE = new Set([429, 500, 503, 504]);

// Key allows 1 active request at a time, so every Gnani call is queued here.
let tail = Promise.resolve();
function serialize(fn) {
  const run = tail.then(fn);
  tail = run.catch(() => {});
  return run;
}

let callCount = 0;

export function gnaniFetch(path, init = {}, { retries = 3 } = {}) {
  return serialize(async () => {
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        callCount++;
        res = await fetch(env.GNANI_BASE_URL + path, {
          ...init,
          headers: { ...init.headers, "X-API-Key-ID": env.GNANI_API_KEY },
          signal: AbortSignal.timeout(60_000),
        });
      } catch (err) {
        if (attempt >= retries) throw new GnaniError(`Network error: ${err.message}`);
        await sleep(backoff(attempt));
        continue;
      }
      console.log(`[gnani] ${init.method || "GET"} ${path} -> ${res.status} (real calls this run: ${callCount})`);
      if (res.ok) return res;

      const body = await res.text();
      if (!RETRYABLE.has(res.status) || attempt >= retries) {
        throw new GnaniError(`Gnani ${res.status}: ${body}`, res.status, body);
      }
      await sleep(backoff(attempt));
    }
  });
}