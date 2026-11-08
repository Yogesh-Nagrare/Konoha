export const isProviderError = (err) => err?.name === "LlmError" || err?.name === "GnaniError";

export function describeError(err) {
  if (!isProviderError(err)) return err?.message || "Server error";
  const who = err.name === "LlmError" ? "The translation service" : "The speech service";
  switch (err.status) {
    case 429:
      return `${who} is rate-limited or its free quota is used up. Wait a few minutes and try again, or switch to another model in the server settings.`;
    case 401:
    case 403:
      return `${who} rejected the API key. Check the key in the server settings.`;
    case 402:
      return `${who} says the account has no credit left.`;
    default:
      return `${who} failed: ${String(err.message).slice(0, 300)}`;
  }
}