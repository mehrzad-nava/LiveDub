import "dotenv/config";
import { readConfig } from "../server/src/config/env.js";
import { Credentials } from "../server/src/providers/credentials.js";
const config = readConfig();
const provider = process.argv[2];
if (provider !== "groq" && provider !== "gemini")
  throw new Error(
    "Use npm run doctor:providers -- groq|gemini. Explicitly checks authentication/model listing only.",
  );
const credentials = new Credentials(config);
console.log(
  JSON.stringify(
    await credentials.test(provider, AbortSignal.timeout(20000), fetch),
    null,
    2,
  ),
);
credentials.dispose();
