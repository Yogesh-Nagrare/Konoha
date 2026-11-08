import { httpError } from "../utils/httpError.js";

export function createLimiter({ windowMs, max, now = Date.now }) {
  const hits = new Map();
  const middleware = (req, res, next) => {
    const t = now();
    if (hits.size > 5000) for (const [k, v] of hits) if (t >= v.reset) hits.delete(k); // keep memory bounded
    const key = req.ip || "unknown";
    const rec = hits.get(key);
    if (!rec || t >= rec.reset) {
      hits.set(key, { count: 1, reset: t + windowMs });
      return next();
    }
    if (rec.count >= max) {
      res.set("Retry-After", String(Math.ceil((rec.reset - t) / 1000)));
      return next(httpError(429, "Too many requests. Please wait a few minutes and try again."));
    }
    rec.count++;
    return next();
  };
  middleware.size = () => hits.size;
  return middleware;
}