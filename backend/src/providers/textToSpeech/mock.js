// Fake audio: a quiet 220 Hz tone, length proportional to text. Marked mock:true.
// Audible so the mix/export steps can be checked by ear, but obviously not speech.
export async function synthesize({ text, voice = "mock", speed = 1.0 }) {
  const sampleRate = 24000;
  const seconds = Math.max(0.5, (text.length * 0.07) / speed);
  const samples = Math.floor(sampleRate * seconds);
  const pcm = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 1500), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return { audio: Buffer.concat([h, pcm]), mimeType: "audio/wav", voice, mock: true };
}