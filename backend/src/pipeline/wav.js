export const TTS_SAMPLE_RATE = 24000; // we request 24 kHz mono 16-bit WAV from Timbre

export function parseWav(buf) {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Not a WAV file");
  }
  let pos = 12;
  let fmt = null;
  while (pos + 8 <= buf.length) {
    const id = buf.toString("ascii", pos, pos + 4);
    let size = buf.readUInt32LE(pos + 4);
    const start = pos + 8;
    if (id === "fmt ") {
      fmt = {
        format: buf.readUInt16LE(start),
        channels: buf.readUInt16LE(start + 2),
        sampleRate: buf.readUInt32LE(start + 4),
        bits: buf.readUInt16LE(start + 14),
      };
    } else if (id === "data") {
      // Streamed WAVs can carry 0 or 0xFFFFFFFF as the size: read to the end of the file.
      if (size === 0 || size === 0xffffffff || start + size > buf.length) size = buf.length - start;
      if (!fmt) break;
      return { ...fmt, data: buf.subarray(start, start + size) };
    }
    pos = start + size + (size % 2);
  }
  throw new Error("WAV is missing its fmt or data chunk");
}

export function wavDuration(buf) {
  const w = parseWav(buf);
  return w.data.length / (w.sampleRate * w.channels * (w.bits / 8));
}

// samples: Int16Array of mono 16-bit PCM.
export function writeWav(samples, sampleRate = TTS_SAMPLE_RATE) {
  const dataBytes = samples.length * 2;
  const out = Buffer.alloc(44 + dataBytes);
  out.write("RIFF", 0); out.writeUInt32LE(36 + dataBytes, 4); out.write("WAVE", 8);
  out.write("fmt ", 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(sampleRate, 24); out.writeUInt32LE(sampleRate * 2, 28);
  out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write("data", 36); out.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) out.writeInt16LE(samples[i], 44 + i * 2);
  return out;
}