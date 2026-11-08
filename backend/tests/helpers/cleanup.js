import fs from "node:fs/promises";

// Windows (and OneDrive especially) can briefly lock files. Retry, and never let cleanup fail a test.
export async function rmQuiet(target) {
  try {
    await fs.rm(target, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  } catch (err) {
    console.warn(`cleanup skipped for ${target}: ${err.code || err.message}`);
  }
}