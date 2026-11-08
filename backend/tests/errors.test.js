import test from "node:test";
import assert from "node:assert/strict";
import { describeError, isProviderError } from "../src/utils/describeError.js";
import { LlmError } from "../src/providers/translator/openaiCompat.js";
import { GnaniError } from "../src/providers/gnaniClient.js";

test("provider errors are described in plain language", () => {
  const quota = describeError(new LlmError("LLM 429: raw json", 429));
  assert.match(quota, /translation service.*quota/i);
  assert.ok(!quota.includes("raw json"));
  assert.match(describeError(new LlmError("x", 401)), /API key/);
  assert.match(describeError(new GnaniError("y", 402)), /credit/);
  assert.match(describeError(new LlmError("boom", 500)), /failed: boom/);
});

test("other errors keep their own message", () => {
  assert.equal(describeError(new Error("plain")), "plain");
  assert.equal(isProviderError(new Error("plain")), false);
  assert.equal(describeError({}), "Server error");
});