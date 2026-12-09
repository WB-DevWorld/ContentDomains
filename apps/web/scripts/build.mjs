import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const mode = process.argv.includes("--preview") ? "preview" : (process.env.NEXT_PUBLIC_MATLAO_MODE ?? "connected");
if (!["connected", "preview"].includes(mode)) throw new Error("Choose connected or preview mode.");
const env = { ...process.env, NEXT_PUBLIC_MATLAO_MODE: mode, NEXT_TELEMETRY_DISABLED: "1" };
const result = spawnSync(process.execPath, [require.resolve("next/dist/bin/next"), "build"], { stdio: "inherit", env });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
if (mode === "preview") {
  const offline = spawnSync(process.execPath, ["scripts/build-offline.mjs"], { stdio: "inherit", env });
  if (offline.error) throw offline.error;
  process.exit(offline.status ?? 1);
}
