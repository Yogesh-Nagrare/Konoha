import { useEffect, useState } from "react";
import { getHealth } from "../../api/projectApi.js";

const LABEL = { stt: "Speech-to-text", tts: "Text-to-speech", llm: "Translation" };

export default function ProviderBanner() {
  const [providers, setProviders] = useState(null);
  useEffect(() => {
    getHealth().then((h) => setProviders(h.providers)).catch(() => {});
  }, []);
  if (!providers) return null;
  const mocked = Object.entries(providers).filter(([, v]) => v === "mock").map(([k]) => LABEL[k]);
  if (mocked.length === 0) return null;
  return (
    <div className="banner">
      Mock mode: {mocked.join(", ")} {mocked.length > 1 ? "are" : "is"} simulated. Those outputs are placeholders, not real results.
    </div>
  );
}