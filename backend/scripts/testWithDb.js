import "dotenv/config";
import { spawn } from "node:child_process";

const base = process.env.MONGODB_URI;
if (!base) {
  console.error("MONGODB_URI is missing from .env");
  process.exit(1);
}

const testUri = base.replace(/^(mongodb(?:\+srv)?:\/\/[^/]+)\/[^/?]*(\?|$)/, "$1/reach-studio-test$2");
if (testUri === base) {
  console.error("Could not build a separate test database URI from MONGODB_URI. Check that it has the form ...mongodb.net/dbname?...");
  process.exit(1);
}

const child = spawn(process.execPath, ["--test"], {
  stdio: "inherit",
  env: { ...process.env, TEST_MONGODB_URI: testUri },
});
child.on("exit", (code) => process.exit(code ?? 1));