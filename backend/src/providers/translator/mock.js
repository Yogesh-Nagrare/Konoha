export async function adapt({ text, targetLang }) {
  return { text: `[MOCK ${targetLang}] ${text}`, model: "mock", mock: true };
}

export async function shorten({ text }) {
  const words = text.split(/\s+/);
  const keep = Math.max(1, Math.floor(words.length * 0.7));
  return { text: words.slice(0, keep).join(" "), model: "mock", mock: true };
}