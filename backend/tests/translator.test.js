import test from "node:test";
import assert from "node:assert/strict";
import { createChatClient } from "../src/providers/translator/openaiCompat.js";
import { createTranslator } from "../src/providers/translator/evon.js";
import { cleanOutput, shortenTargetPct } from "../src/providers/translator/prompts.js";
import { scriptOk, scriptRatio } from "../src/providers/translator/scriptCheck.js";
import * as mock from "../src/providers/translator/mock.js";

const TAMIL = "வணக்கம் நண்பர்களே";
const HINDI = "नमस्ते दोस्तों";
const fakeClient = (replies) => {
  const calls = [];
  return { calls, chat: async (m) => { calls.push(m); return replies.shift(); } };
};

test("script check accepts the right script and rejects the wrong one", () => {
  assert.ok(scriptOk(TAMIL, "ta-IN"));
  assert.ok(!scriptOk(HINDI, "ta-IN"));
  assert.ok(scriptOk("Hello friends", "en-IN"));
});

test("Hindi and Marathi share Devanagari, so this check cannot separate them", () => {
  assert.ok(scriptOk("मी बाजारात जातोय", "hi-IN"));
});

test("text with no letters fails the check", () => {
  assert.equal(scriptRatio("123 !!", "ta-IN"), null);
  assert.ok(!scriptOk("123 !!", "ta-IN"));
});

test("cleanOutput strips reasoning blocks and wrapping quotes", () => {
  assert.equal(cleanOutput(`<think>hmm</think>"${TAMIL}"`), TAMIL);
  assert.equal(cleanOutput("<think>never closed"), "");
});

test("shorten target is measured from real audio and clamped", () => {
  assert.equal(shortenTargetPct(6, 4), 61);
  assert.equal(shortenTargetPct(4, 6), 95);
  assert.equal(shortenTargetPct(100, 1), 30);
});

test("adapt cleans the reply and puts language and slot in the prompt", async () => {
  const client = fakeClient([`  "${TAMIL}"  `]);
  const out = await createTranslator(client).adapt({ text: "नमस्ते दोस्तों", sourceLang: "hi-IN", targetLang: "ta-IN", slotSec: 2.5 });
  assert.equal(out.text, TAMIL);
  assert.equal(out.mock, false);
  assert.match(client.calls[0][0].content, /Tamil/);
  assert.match(client.calls[0][1].content, /2\.5 seconds/);
});

test("wrong script is retried once, then accepted", async () => {
  const client = fakeClient([HINDI, TAMIL]);
  const out = await createTranslator(client).adapt({ text: "hi", sourceLang: "hi-IN", targetLang: "ta-IN", slotSec: 2 });
  assert.equal(out.text, TAMIL);
  assert.equal(client.calls.length, 2);
});

test("wrong script twice is an error, never silently accepted", async () => {
  const client = fakeClient([HINDI, HINDI]);
  await assert.rejects(
    createTranslator(client).adapt({ text: "hi", sourceLang: "hi-IN", targetLang: "ta-IN", slotSec: 2 }),
    /script/
  );
});

test("chat client builds the right request", async () => {
  const real = globalThis.fetch;
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url, init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
  };
  try {
    const client = createChatClient({ baseUrl: "http://host:8000/v1/", apiKey: "k", model: "m", disableThinking: true, retries: 0 });
    assert.equal(await client.chat([{ role: "user", content: "x" }]), "ok");
    assert.equal(seen.url, "http://host:8000/v1/chat/completions");
    assert.equal(seen.init.headers.Authorization, "Bearer k");
    assert.deepEqual(seen.body.chat_template_kwargs, { enable_thinking: false });
    assert.equal(seen.body.model, "m");
  } finally {
    globalThis.fetch = real;
  }
});

test("a 400 from the server is not retried", async () => {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("bad request", { status: 400 }); };
  try {
    const client = createChatClient({ baseUrl: "http://h/v1", model: "m", retries: 2 });
    await assert.rejects(client.chat([{ role: "user", content: "x" }]), /LLM 400/);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = real;
  }
});

test("mock translator is labelled and shorten really shortens", async () => {
  const a = await mock.adapt({ text: "one two three four five", targetLang: "ta-IN" });
  assert.equal(a.mock, true);
  assert.match(a.text, /^\[MOCK ta-IN\]/);
  const s = await mock.shorten({ text: "one two three four five six seven eight nine ten" });
  assert.ok(s.text.split(" ").length < 10);
});

test("chat client sends the token limit under the configured parameter name", async () => {
  const real = globalThis.fetch;
  let body;
  globalThis.fetch = async (url, init) => {
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
  };
  try {
    await createChatClient({ baseUrl: "http://h/v1", model: "m", retries: 0, tokenParam: "max_completion_tokens" }).chat([{ role: "user", content: "x" }], { maxTokens: 77 });
    assert.equal(body.max_completion_tokens, 77);
    assert.equal(body.max_tokens, undefined);
    await createChatClient({ baseUrl: "http://h/v1", model: "m", retries: 0 }).chat([{ role: "user", content: "x" }], { maxTokens: 55 });
    assert.equal(body.max_tokens, 55);
  } finally {
    globalThis.fetch = real;
  }
});

test("chat client applies default temperature and extra body fields, and core fields win", async () => {
  const real = globalThis.fetch;
  let body;
  globalThis.fetch = async (url, init) => {
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
  };
  try {
    const client = createChatClient({
      baseUrl: "http://h/v1", model: "m", retries: 0, defaultTemperature: 0.6,
      extraBody: { top_p: 0.95, repetition_penalty: 1.1, model: "should-be-ignored" },
    });
    await client.chat([{ role: "user", content: "x" }]);
    assert.equal(body.temperature, 0.6);
    assert.equal(body.top_p, 0.95);
    assert.equal(body.repetition_penalty, 1.1);
    assert.equal(body.model, "m");
    await client.chat([{ role: "user", content: "x" }], { temperature: 0.1 });
    assert.equal(body.temperature, 0.1);
  } finally {
    globalThis.fetch = real;
  }
});

test("chat client uses its default token limit and omits temperature when null", async () => {
  const real = globalThis.fetch;
  let body;
  globalThis.fetch = async (url, init) => {
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
  };
  try {
    await createChatClient({ baseUrl: "http://h/v1", model: "m", retries: 0, defaultMaxTokens: 777, defaultTemperature: null })
      .chat([{ role: "user", content: "x" }]);
    assert.equal(body.max_tokens, 777);
    assert.equal("temperature" in body, false);
  } finally {
    globalThis.fetch = real;
  }
});

test("an empty reply cut off by the token limit gives a clear error", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "length" }] }), { status: 200 });
  try {
    await assert.rejects(
      createChatClient({ baseUrl: "http://h/v1", model: "m", retries: 0 }).chat([{ role: "user", content: "x" }]),
      /output tokens/
    );
  } finally {
    globalThis.fetch = real;
  }
});

test("a 429 is retried after the Retry-After delay, then succeeds", async () => {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls < 2) return new Response("slow down", { status: 429, headers: { "retry-after": "0" } });
    return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 });
  };
  try {
    const out = await createChatClient({ baseUrl: "http://h/v1", model: "m", retries: 2, retryBaseMs: 1 }).chat([{ role: "user", content: "x" }]);
    assert.equal(out, "ok");
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = real;
  }
});