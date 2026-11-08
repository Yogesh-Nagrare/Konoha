import env from "../../config/env.js";
import * as mock from "./mock.js";
import { createChatClient } from "./openaiCompat.js";
import { createTranslator } from "./evon.js";

export function buildFallbackTranslator() {
  const t = env.FALLBACK_LLM_TEMPERATURE.trim();
  return createTranslator(
    createChatClient({
      baseUrl: env.FALLBACK_LLM_BASE_URL,
      apiKey: env.FALLBACK_LLM_API_KEY,
      model: env.FALLBACK_LLM_MODEL,
      tokenParam: env.FALLBACK_LLM_TOKEN_PARAM,
      defaultMaxTokens: env.FALLBACK_LLM_MAX_TOKENS,
      defaultTemperature: t === "" ? null : Number(t),
      extraBody: env.FALLBACK_LLM_EXTRA_BODY_OBJ,
    }),
    { model: "fallback" }
  );
}

let impl;
function get() {
  if (impl) return impl;
  if (env.LLM_PROVIDER === "mock") {
    impl = mock;
  } else if (env.LLM_PROVIDER === "evon") {
    impl = createTranslator(
      createChatClient({
        baseUrl: env.EVON_URL,
        apiKey: env.EVON_API_KEY,
        model: env.EVON_MODEL,
        disableThinking: env.EVON_DISABLE_THINKING,
        defaultTemperature: 0.6,
        extraBody: { top_p: 0.95, repetition_penalty: 1.1 },
      }),
      { model: "evon" }
    );
  } else {
    impl = buildFallbackTranslator();
  }
  return impl;
}

export const adapt = (args) => get().adapt(args);
export const shorten = (args) => get().shorten(args);