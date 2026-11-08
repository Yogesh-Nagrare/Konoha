// FRONTEND_URL may hold several comma-separated origins. A trailing slash would break CORS, so it is stripped.
export const parseOrigins = (value) =>
  String(value ?? "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);