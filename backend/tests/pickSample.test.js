import test from "node:test";
import assert from "node:assert/strict";
import { pickSample } from "../../frontend/src/lib/pickSample.js";

const manifest = {
  "timbre-v3.0:Shivani|mr-IN": "a.m4a",
  "timbre-v3.0:Shivani|ta-IN": "b.m4a",
  "timbre-v3.0:Avinash|mr-IN": "c.m4a",
  "timbre-v2.5:Zahira|mr-IN": "d.m4a",
};

test("an exact sample in the selected language wins", () => {
  assert.deepEqual(pickSample(manifest, "timbre-v3.0:Shivani", "ta-IN"), { file: "b.m4a", language: "ta-IN", exact: true });
});

test("a multilingual voice falls back to a sample in another language, and says so", () => {
  assert.deepEqual(pickSample(manifest, "timbre-v3.0:Avinash", "ta-IN"), { file: "c.m4a", language: "mr-IN", exact: false });
});

test("the fallback prefers Hindi, then Marathi, then English", () => {
  const m = { "timbre-v3.0:Tarika|en-IN": "e", "timbre-v3.0:Tarika|mr-IN": "m", "timbre-v3.0:Tarika|hi-IN": "h" };
  assert.equal(pickSample(m, "timbre-v3.0:Tarika", "ta-IN").language, "hi-IN");
  delete m["timbre-v3.0:Tarika|hi-IN"];
  assert.equal(pickSample(m, "timbre-v3.0:Tarika", "ta-IN").language, "mr-IN");
  delete m["timbre-v3.0:Tarika|mr-IN"];
  assert.equal(pickSample(m, "timbre-v3.0:Tarika", "ta-IN").language, "en-IN");
  assert.equal(pickSample({ "timbre-v3.0:Tarika|bn-IN": "b" }, "timbre-v3.0:Tarika", "ta-IN").language, "bn-IN");
});

test("a v2.5 voice never borrows a sample from another language", () => {
  assert.equal(pickSample(manifest, "timbre-v2.5:Zahira", "ta-IN"), null);
  assert.equal(pickSample(manifest, "timbre-v2.5:Asmita", "ta-IN"), null);
});

test("voices with no sample, a missing manifest, or a similar name give nothing", () => {
  assert.equal(pickSample(manifest, "timbre-v3.0:Kalpana", "ta-IN"), null);
  assert.equal(pickSample({}, "timbre-v3.0:Shivani", "ta-IN"), null);
  assert.equal(pickSample(undefined, "timbre-v3.0:Shivani", "ta-IN"), null);
  assert.equal(pickSample({ "timbre-v3.0:ShivaniX|mr-IN": "x" }, "timbre-v3.0:Shivani", "ta-IN"), null);
});