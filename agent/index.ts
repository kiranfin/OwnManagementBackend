import { Agent } from "./agent";
import { BackendClient } from "./client";
import { loadSettings } from "./config";
import { runEnroll } from "./enroll";
import { AGENT_VERSION } from "./version";

const log = (message: string) => console.log(message);

function main() {
  let settings;

  try {
    settings = loadSettings();
  } catch (error) {
    log(`om-agent cannot start: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }

  log(`om-agent ${AGENT_VERSION} reporting to ${settings.url}`);
  process.on("SIGTERM", () => {
    log("om-agent stopping");
    process.exit(0);
  });

  new Agent({ client: new BackendClient(settings.url, settings.token), dockerHost: settings.dockerHost, log })
    .start()
    .catch((error: unknown) => {
      log(`om-agent crashed: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    });
}

if (process.argv[2] === "enroll") void runEnroll(process.argv.slice(3));
else main();
