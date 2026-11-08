import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseSilences, buildSegments, splitAudio } from "../src/pipeline/splitSegments.js";
import { runFfmpeg } from "../src/pipeline/ffmpeg.js";

const pairs = (segs) => segs.map((s) => [s.start, s.end]);

test("parseSilences reads ffmpeg output, including a silence open at EOF", () => {
  const log = [
    "[silencedetect @ 0x1] silence_start: 2.0015",
    "[silencedetect @ 0x1] silence_end: 3.5 | silence_duration: 1.4985",
    "[silencedetect @ 0x1] silence_start: 8",
  ].join("\n");
  assert.deepEqual(parseSilences(log, 10), [
    { start: 2.0015, end: 3.5 },
    { start: 8, end: 10 },
  ]);
});

test("three speech runs between two pauses", () => {
  const segs = buildSegments({ silences: [{ start: 2, end: 3 }, { start: 6, end: 7 }], duration: 10 });
  assert.deepEqual(pairs(segs), [[0, 2], [3, 6], [7, 10]]);
});

test("leading silence is skipped", () => {
  const segs = buildSegments({ silences: [{ start: 0, end: 1.5 }], duration: 5 });
  assert.deepEqual(pairs(segs), [[1.5, 5]]);
});

test("a tiny blip is dropped", () => {
  const segs = buildSegments({ silences: [{ start: 0.2, end: 2 }], duration: 5 });
  assert.deepEqual(pairs(segs), [[2, 5]]);
});

test("a very short segment merges into its neighbour", () => {
  const segs = buildSegments({ silences: [{ start: 0.6, end: 1.1 }], duration: 4 });
  assert.deepEqual(pairs(segs), [[0, 4]]);
});

test("a 60 s run with no pause is split into three equal parts", () => {
  const segs = buildSegments({ silences: [], duration: 60, maxLen: 25 });
  assert.deepEqual(pairs(segs), [[0, 20], [20, 40], [40, 60]]);
});

test("integration: ffmpeg finds the pause in a synthetic tone", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "reach-"));
  try {
    const wav = path.join(dir, "tone.wav");
    await runFfmpeg([
      "-f", "lavfi", "-i", "sine=frequency=440:duration=5",
      "-af", "volume=enable='between(t,2,3)':volume=0",
      "-ar", "16000", "-ac", "1", wav,
    ]);
    const segs = await splitAudio({ wavPath: wav, outDir: path.join(dir, "segs") });
    assert.equal(segs.length, 2);
    assert.ok(Math.abs(segs[0].endSec - 2) < 0.2, `first segment ends at ${segs[0].endSec}`);
    assert.ok(Math.abs(segs[1].startSec - 3) < 0.2, `second segment starts at ${segs[1].startSec}`);
    for (const s of segs) await fs.access(s.clipPath);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});