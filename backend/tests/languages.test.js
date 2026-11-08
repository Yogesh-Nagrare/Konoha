import test from "node:test";
import assert from "node:assert/strict";
import { validateTargets, validateSource, resolveTargets, majorityLanguage, languageName } from "../src/providers/languages.js";

test("any supported pair is accepted", () => {
  assert.deepEqual(validateTargets(["ta-IN", "mr-IN"], "hi-IN"), ["ta-IN", "mr-IN"]);
  assert.deepEqual(validateTargets(["hi-IN"], "ta-IN"), ["hi-IN"]); // Tamil -> Hindi works too
  assert.deepEqual(validateTargets(["en-IN"], "pa-IN"), ["en-IN"]);
});

test("duplicates are removed", () => {
  assert.deepEqual(validateTargets(["ta-IN", "ta-IN"], "auto"), ["ta-IN"]);
});

test("rejects empty, unsupported, and same-as-source targets", () => {
  assert.throws(() => validateTargets([], "hi-IN"), /at least one/);
  assert.throws(() => validateTargets(["xx-XX"], "hi-IN"), /Unsupported target/);
  assert.throws(() => validateTargets(["hi-IN"], "hi-IN"), /same as the source/);
});

test("source must be auto or supported", () => {
  assert.equal(validateSource("auto"), "auto");
  assert.throws(() => validateSource("hi"), /Unsupported source/);
});

test("with auto source, a target equal to the detected language is skipped", () => {
  assert.deepEqual(resolveTargets("hi-IN", ["hi-IN", "ta-IN"]), { run: ["ta-IN"], skipped: ["hi-IN"] });
});

test("majority vote ignores junk and picks the most common language", () => {
  assert.equal(majorityLanguage(["hi-IN", "en-IN", "hi-IN", null, "xx-XX"]), "hi-IN");
  assert.equal(majorityLanguage(["mr-IN", "hi-IN"]), "mr-IN"); // tie: first seen
  assert.equal(majorityLanguage([null, undefined]), null);
});

test("language names come from the registry", () => {
  assert.equal(languageName("mr-IN"), "Marathi");
});