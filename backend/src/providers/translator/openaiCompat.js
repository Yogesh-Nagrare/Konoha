const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export class LlmError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "LlmError";
    this.status = status;
  }
}

// Waits at least the exponential backoff, or the server's Retry-After if that is longer (capped at 30 s).
function retryDelayMs(res, attempt, base) {
  const backoff = base * 2 ** attempt;
  const header = res?.headers?.get("retry-after");
  const secs = header == null ? NaN : Number(header);
  return Number.isFinite(secs) && secs >= 0 ? Math.min(30000, Math.max(backoff, secs * 1000)) : backoff;
}

// Works with any server exposing OpenAI-style /chat/completions (vLLM, SGLang, hosted).
export function createChatClient({
  baseUrl, apiKey = "", model, timeoutMs = 120000, disableThinking = false, retries = 2, retryBaseMs = 1000,
  tokenParam = "max_tokens", defaultTemperature = 0.3, defaultMaxTokens = 512, extraBody = {},
}) {
  if (!baseUrl) throw new LlmError("LLM base URL is not configured");
  const url = baseUrl.replace(/\/+$/, "") + "/chat/completions";

  return {
    // temperature null/undefined = leave it out, so the provider's own default applies
    async chat(messages, { temperature = defaultTemperature, maxTokens = defaultMaxTokens } = {}) {
      const body = { ...extraBody, model, messages, [tokenParam]: maxTokens }; // extraBody can't override core fields
      if (temperature != null) body.temperature = temperature;
      if (disableThinking) body.chat_template_kwargs = { ...(extraBody.chat_template_kwargs ?? {}), enable_thinking: false };

      for (let attempt = 0; ; attempt++) {
        let res;
        try {
          res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(timeoutMs),
          });
        } catch (err) {
          if (attempt >= retries) throw new LlmError(`LLM network error: ${err.message}`);
          await sleep(retryBaseMs * 2 ** attempt);
          continue;
        }

        if (res.ok) {
          const data = await res.json();
          const choice = data?.choices?.[0];
          const text = choice?.message?.content;
          if (typeof text !== "string") throw new LlmError("LLM response had no message content");
          if (text === "" && choice?.finish_reason === "length") {
            throw new LlmError(
              "The model used all of its output tokens before writing an answer (often spent on reasoning). Raise FALLBACK_LLM_MAX_TOKENS or lower the model's reasoning effort."
            );
          }
          return text;
        }

        const detail = (await res.text()).slice(0, 500);
        if (!RETRYABLE.has(res.status) || attempt >= retries) throw new LlmError(`LLM ${res.status}: ${detail}`, res.status);
        await sleep(retryDelayMs(res, attempt, retryBaseMs));
      }
    },
  };
}