import { httpError } from "./httpError.js";

// Accepts ["ta-IN"], '["ta-IN","mr-IN"]' or "ta-IN,mr-IN".
export function parseTargets(v) {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v !== "string") return [];
  const s = v.trim();
  if (s.startsWith("[")) {
    try {
      const arr = JSON.parse(s);
      return Array.isArray(arr) ? arr.map(String) : [];
    } catch {
      throw httpError(400, "targetLanguages is not valid JSON.");
    }
  }
  return s.split(",").map((x) => x.trim()).filter(Boolean);
}