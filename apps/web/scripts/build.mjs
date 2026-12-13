import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
// Preview mode was removed on 11 December 2026 (M-016). The v10 prototype lives in references/prototypes/v10.
const mode = process.env.NEXT_PUBLIC_MATLAO_MODE ?? "connected";
if (mode !== "connected") throw new Error("Only the connected build exists. The prototype is in references/prototypes/v10.");
await import("./copy-map-worker.mjs");
const env = { ...process.env, NEXT_PUBLIC_MATLAO_MODE: mode, NEXT_TELEMETRY_DISABLED: "1" };
const result = spawnSync(process.execPath, [require.resolve("next/dist/bin/next"), "build"], { stdio: "inherit", env });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
