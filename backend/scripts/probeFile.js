import { runFfmpeg } from "../src/pipeline/ffmpeg.js";

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/probeFile.js "<path to a video or audio file>"');
  process.exit(1);
}
try {
  const { stderr } = await runFfmpeg(["-i", file, "-f", "null", "-"]);
  const lines = stderr.split(/[\r\n]+/);
  lines.filter((l) => /Duration:|Stream #/.test(l)).forEach((l) => console.log(l.trim()));
  console.log("decoded length:", lines.filter((l) => /time=\d/.test(l)).at(-1)?.match(/time=(\S+)/)?.[1]);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}