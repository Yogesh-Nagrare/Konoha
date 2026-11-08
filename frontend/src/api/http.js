export const BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function request(path, { method = "GET", json } = {}) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: json !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: json !== undefined ? JSON.stringify(json) : undefined,
    });
  } catch {
    throw new ApiError("Could not reach the server. Free hosting sleeps when idle, so try again in a minute.");
  }
  const text = await res.text();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch { /* non-JSON error page */ }
  if (!res.ok) {
    const transient = [502, 503, 504].includes(res.status) && !body.error;
    throw new ApiError(
      transient ? "The server is restarting or waking up. Wait a few seconds and try again." : body.error || `Request failed (${res.status})`,
      res.status
    );
  }
  return body;
}