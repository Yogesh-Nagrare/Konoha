import path from "node:path";

// Clearly labelled fake output. In auto mode it pretends Hindi, and mock:true marks it as fake.
export async function transcribe({ filePath, language = "auto" }) {
  return {
    text: `[MOCK] ${path.basename(filePath)}`,
    model: "mock",
    language: language === "auto" ? "hi-IN" : language,
    mock: true,
  };
}