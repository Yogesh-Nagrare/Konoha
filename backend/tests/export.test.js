import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runFfmpeg, probeDuration } from "../src/pipeline/ffmpeg.js";
import { muxArgs, muxDub, ensureDubbedVideo } from "../src/pipeline/exportVideo.js";
import { writeWav } from "../src/pipeline/wav.js";
import { projectPaths } from "../src/utils/files.js";
import { rmQuiet } from "./helpers/cleanup.js";
import { iso3 } from "../src/pipeline/exportVideo.js";


const created = [];
const newId = () => {
  const id = randomUUID().replace(/-/g, "").slice(0, 24);
  created.push(id);
  return id;
};
after(async () => {
  for (const id of created) await rmQuiet(projectPaths(id).outputs);
});

async function fixture(sec = 4) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "reach-export-"));
  const videoPath = path.join(dir, "src.mp4");
  await runFfmpeg([
    "-f", "lavfi", "-i", `sine=frequency=440:duration=${sec}`,
    "-f", "lavfi", "-i", `color=c=black:s=64x64:r=10:d=${sec}`,
    "-c:v", "mpeg4", "-c:a", "aac", "-shortest", videoPath,
  ]);
  const audioPath = path.join(dir, "dub.wav");
  await fs.writeFile(audioPath, writeWav(new Int16Array(24000 * sec).fill(800), 24000));
  return { dir, videoPath, audioPath };
}

test("mux copies video by default and re-encodes only when asked", () => {
  const base = { videoPath: "v", audioPath: "a", outPath: "o" };
  const copy = muxArgs(base);
  assert.ok(copy.join(" ").includes("-c:v copy"));
  assert.ok(!copy.includes("libx264"));
  const re = muxArgs({ ...base, reencode: true });
  assert.ok(re.includes("libx264"));
  assert.ok(!re.join(" ").includes("-c:v copy"));
});

test("mux maps the original video and the dub audio, never the original audio", () => {
  const args = muxArgs({ videoPath: "v", audioPath: "a", outPath: "o" }).join(" ");
  assert.ok(args.includes("-map 0:v:0"));
  assert.ok(args.includes("-map 1:a:0"));
  assert.ok(!args.includes("0:a"));
});

test("mux produces an mp4 with the original video and AAC audio", async () => {
  const { dir, videoPath, audioPath } = await fixture();
  try {
    const out = path.join(dir, "out.mp4");
    const r = await muxDub({ videoPath, audioPath, outPath: out });
    assert.equal(r.reencoded, false);
    assert.ok(Math.abs((await probeDuration(out)) - 4) < 0.5);
    const { stderr } = await runFfmpeg(["-i", out, "-f", "null", "-"]);
    assert.match(stderr, /Video: mpeg4/);
    assert.match(stderr, /Audio: aac/);
  } finally {
    await rmQuiet(dir);
  }
});

test("the dubbed video is cached, and rebuilt only when the dub audio is newer", async () => {
  const { dir, videoPath, audioPath } = await fixture();
  const project = { _id: newId(), videoPath };
  try {
    const first = await ensureDubbedVideo({ project, language: "ta-IN", audioPath });
    const m1 = (await fs.stat(first)).mtimeMs;
    assert.equal(await ensureDubbedVideo({ project, language: "ta-IN", audioPath }), first);
    assert.equal((await fs.stat(first)).mtimeMs, m1); // served from cache, not rebuilt

    const future = new Date(Date.now() + 60000);
    await fs.utimes(audioPath, future, future); // as if a re-render had just rewritten the audio
    await ensureDubbedVideo({ project, language: "ta-IN", audioPath });
    assert.ok((await fs.stat(first)).mtimeMs > m1);
    await assert.rejects(fs.access(first + ".part")); // no leftovers
  } finally {
    await rmQuiet(dir);
  }
});

test("a missing original video or dub audio gives a clear 404", async () => {
  const { dir, videoPath, audioPath } = await fixture(2);
  const id = newId();
  try {
    await assert.rejects(
      ensureDubbedVideo({ project: { _id: id, videoPath: path.join(dir, "gone.mp4") }, language: "ta-IN", audioPath }),
      (e) => e.status === 404 && /upload it again/i.test(e.message)
    );
    await assert.rejects(
      ensureDubbedVideo({ project: { _id: id, videoPath }, language: "ta-IN", audioPath: path.join(dir, "gone.wav") }),
      (e) => e.status === 404
    );
  } finally {
    await rmQuiet(dir);
  }
});

test("a failed build leaves no half-written file behind", async () => {
  const { dir, audioPath } = await fixture(2);
  const bad = path.join(dir, "bad.mp4");
  await fs.writeFile(bad, "this is not a video");
  const id = newId();
  try {
    await assert.rejects(ensureDubbedVideo({ project: { _id: id, videoPath: bad }, language: "ta-IN", audioPath }));
    const out = path.join(projectPaths(id).outputs, "dub_ta-IN.subs.mp4");
    await assert.rejects(fs.access(out));
    await assert.rejects(fs.access(out + ".part"));
  } finally {
    await rmQuiet(dir);
  }
});


test("muxArgs adds a subtitle input and track only when an srt is given", () => {
  const base = { videoPath: "v", audioPath: "a", outPath: "o" };
  assert.ok(!muxArgs(base).includes("mov_text"));
  const withSrt = muxArgs({ ...base, srtPath: "s.srt", language: "mr-IN" }).join(" ");
  assert.ok(withSrt.includes("-map 2:s:0"));
  assert.ok(withSrt.includes("-c:s mov_text"));
  assert.ok(withSrt.includes("language=mar"));
  assert.equal(iso3("ta-IN"), "tam");
  assert.equal(iso3("xx-XX"), null);
});

test("the mp4 carries the subtitles as a selectable track", async () => {
  const { dir, videoPath, audioPath } = await fixture();
  try {
    const srt = path.join(dir, "dub.srt");
    await fs.writeFile(srt, "1\n00:00:00,000 --> 00:00:02,000\nनमस्ते\n", "utf8");
    const out = path.join(dir, "out.mp4");
    await muxDub({ videoPath, audioPath, outPath: out, srtPath: srt, language: "mr-IN" });
    const { stderr } = await runFfmpeg(["-i", out, "-f", "null", "-"]);
    assert.match(stderr, /Subtitle: mov_text/);
    assert.match(stderr, /\(mar\)/);
  } finally {
    await rmQuiet(dir);
  }
});