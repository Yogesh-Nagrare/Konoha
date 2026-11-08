import "dotenv/config";
import { z } from "zod";
import { AUTO, isSupported } from "../providers/languages.js";

const bool = z.enum(["true", "false"]).transform((v) => v === "true");
const str = (def = "") => z.string().optional().default(def);

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(5000),
  FRONTEND_URL: z.string().default("http://localhost:5173"),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),

  GNANI_API_KEY: str(),
  GNANI_BASE_URL: z.string().default("https://api.vachana.ai"),
  STT_MODEL: z.string().default("prisma-v2.5"),
  TTS_MODEL: z.string().default("timbre-v2.5"),
  // SOURCE_LANGUAGE: z.string().default("hi-IN"),
  
  SOURCE_LANGUAGE: z.string().default("auto"),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).default(1),

  LLM_PROVIDER: z.enum(["evon", "fallback", "mock"]).default("mock"),
  EVON_URL: str(),
  FALLBACK_LLM_API_KEY: str(),
  FALLBACK_LLM_MODEL: str(),
  FALLBACK_LLM_BASE_URL: str(),
  FALLBACK_LLM_TOKEN_PARAM: z.enum(["max_tokens", "max_completion_tokens"]).default("max_tokens"),
  FALLBACK_LLM_MAX_TOKENS: z.coerce.number().int().min(64).default(1024),
  FALLBACK_LLM_TEMPERATURE: str(),
  FALLBACK_LLM_EXTRA_BODY: str(),
  EVON_MODEL: z.string().default("gnani/gnani-evon-v3.3-30B-A3B"),
  EVON_API_KEY: str(),
  EVON_DISABLE_THINKING: bool.default("true"),

  MOCK_STT: bool.default("true"),
  MOCK_TTS: bool.default("true"),

  DUB_CONCURRENCY: z.coerce.number().int().min(1).default(1),
  MAX_FIT_TRIES: z.coerce.number().int().min(1).default(3),
  QA_FLAG_THRESHOLD: z.coerce.number().min(0).max(1).default(0.7),
  MAX_UPLOAD_MB: z.coerce.number().default(200),
  STORAGE_DIR: z.string().default("./storage"),
  QA_BACKTRANSCRIBE: bool.default("true"),
  SILENCE_DB: z.coerce.number().min(-80).max(-10).default(-35),
  MIN_SILENCE_SEC: z.coerce.number().min(0.05).max(3).default(0.35),
  MAX_SEGMENT_SEC: z.coerce.number().min(3).max(29).default(25),
  MAX_VIDEO_SEC: z.coerce.number().min(5).max(600).default(60),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}
const env = parsed.data;

// after `const env = parsed.data;`
if (env.SOURCE_LANGUAGE !== AUTO && !isSupported(env.SOURCE_LANGUAGE)) {
  console.error(`SOURCE_LANGUAGE must be "auto" or one of the supported codes, got "${env.SOURCE_LANGUAGE}"`);
  process.exit(1);
}

// Fail loudly instead of silently falling back to fake output.
if ((!env.MOCK_STT || !env.MOCK_TTS) && !env.GNANI_API_KEY) {
  console.error("GNANI_API_KEY is required when MOCK_STT or MOCK_TTS is false");
  process.exit(1);
}
if (env.LLM_PROVIDER === "fallback" && !(env.FALLBACK_LLM_BASE_URL && env.FALLBACK_LLM_API_KEY && env.FALLBACK_LLM_MODEL)) {
  console.error("FALLBACK_LLM_BASE_URL, FALLBACK_LLM_API_KEY and FALLBACK_LLM_MODEL are required when LLM_PROVIDER=fallback");
  process.exit(1);
}
if (env.LLM_PROVIDER === "evon" && !env.EVON_URL) {
  console.error("EVON_URL is required when LLM_PROVIDER=evon");
  process.exit(1);
}

env.FALLBACK_LLM_EXTRA_BODY_OBJ = {};
if (env.FALLBACK_LLM_EXTRA_BODY.trim()) {
  try {
    const obj = JSON.parse(env.FALLBACK_LLM_EXTRA_BODY);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new Error("not an object");
    env.FALLBACK_LLM_EXTRA_BODY_OBJ = obj;
  } catch {
    console.error('FALLBACK_LLM_EXTRA_BODY must be a JSON object, for example {"reasoning_effort":"low"}');
    process.exit(1);
  }
}
const temp = env.FALLBACK_LLM_TEMPERATURE.trim();
if (temp !== "" && !(Number.isFinite(Number(temp)) && Number(temp) >= 0 && Number(temp) <= 2)) {
  console.error("FALLBACK_LLM_TEMPERATURE must be a number from 0 to 2, or empty to use the provider's default");
  process.exit(1);
}
export default env;