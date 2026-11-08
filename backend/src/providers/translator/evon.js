import { LlmError } from "./openaiCompat.js";
import { adaptPrompt, shortenPrompt, cleanOutput } from "./prompts.js";
import { scriptOk, scriptName } from "./scriptCheck.js";

export function createTranslator(client, { model = "evon" } = {}) {
  async function run(messages, targetLang) {
    let text = cleanOutput(await client.chat(messages));
    if (text && scriptOk(text, targetLang)) return { text, model, mock: false };

    // One retry, naming the problem. Never accept output in the wrong script.
    const retry = [
      ...messages,
      { role: "assistant", content: text },
      { role: "user", content: `That was not written in ${scriptName(targetLang)} script. Reply again with ONLY the line, in ${scriptName(targetLang)} script.` },
    ];
    text = cleanOutput(await client.chat(retry));
    if (!text || !scriptOk(text, targetLang)) {
      throw new LlmError(`Model did not return ${scriptName(targetLang)} script for ${targetLang}`);
    }
    return { text, model, mock: false };
  }

  return {
    adapt: (args) => run(adaptPrompt(args), args.targetLang),
    shorten: (args) => run(shortenPrompt(args), args.targetLang),
  };
}