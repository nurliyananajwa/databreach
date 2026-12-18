import "server-only";

import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import path from "node:path";
import { INCIDENT_TYPES, type IncidentType } from "./incidents";

export type NlpResult = { type: IncidentType | null; reason: "suggestion" | "uncertain" | "insufficient_evidence" | "unavailable" | "privacy" };
const unavailable: NlpResult = { type: null, reason: "unavailable" };
let active = 0;

export function localNlpEnabled() {
  // This is a laptop-only experiment, not a production inference service.
  return process.env.PYTHON_NLP === "true" && process.env.NODE_ENV === "development" && !process.env.VERCEL;
}

export async function classifyLocally(text: string): Promise<NlpResult> {
  if (!localNlpEnabled() || active >= 2 || typeof text !== "string" || text.length > 4161) return unavailable;
  active++;
  try { return await new Promise<NlpResult>((resolve) => {
    let finished = false;
    let output = "";
    const child: ChildProcessWithoutNullStreams = spawn(process.env.PYTHON_NLP_COMMAND || "python", [
      "-I", "-B", "-X", "utf8", path.join(process.cwd(), "nlp", "classifier.py")
    ], {
      shell: false,
      windowsHide: true,
      stdio: "pipe",
      // Do not forward database credentials or other application secrets.
      env: { NODE_ENV: "development", PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR,
        TEMP: process.env.TEMP, TMP: process.env.TMP },
    });
    function finish(result: NlpResult) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      active--;
      resolve(result);
    }
    const timer = setTimeout(() => { child.kill(); finish(unavailable); }, 4000);
    // Drain stderr without retaining or logging its contents.
    child.stderr.resume();
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      output += chunk;
      if (output.length > 1024) { child.kill(); finish(unavailable); }
    });
    child.on("error", () => finish(unavailable));
    child.stdin.on("error", () => { child.kill(); finish(unavailable); });
    child.on("close", (code) => {
      if (finished) return;
      if (code !== 0) return finish(unavailable);
      try {
        const result = JSON.parse(output);
        const type = result.type;
        const reason = result.reason;
        if (INCIDENT_TYPES.includes(type) && reason === "suggestion") return finish({ type, reason });
        if (type === null && (reason === "uncertain" || reason === "insufficient_evidence")) return finish({ type, reason });
      } catch { /* malformed process output; no narrative is logged */ }
      finish(unavailable);
    });
    // No shell interpolation, command arguments, report persistence or logging.
    child.stdin.end(JSON.stringify({ text }), "utf8");
  }); } catch {
    // Also handle synchronous launch errors without leaving the concurrency slot occupied.
    active--;
    return unavailable;
  }
}
