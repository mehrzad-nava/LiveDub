import "dotenv/config";
import { LocalRuntime, localConfig } from "../server/src/providers/local.js";
const runtime = new LocalRuntime(localConfig());
try {
  const status = await runtime.probe(AbortSignal.timeout(125000), true);
  console.log(JSON.stringify(status, null, 2));
  process.exitCode = status.sttVerified && status.translationVerified ? 0 : 1;
} finally {
  runtime.stop();
}
