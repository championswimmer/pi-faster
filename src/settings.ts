import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

function agentDir(): string {
  return process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
}

export function settingsPath(): string {
  return join(agentDir(), "pi-faster.json");
}

export function loadEnabled(file = settingsPath()): boolean {
  try {
    return JSON.parse(readFileSync(file, "utf8")).enabled === true;
  } catch {
    return false;
  }
}

export function saveEnabled(enabled: boolean, file = settingsPath()): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ enabled }, null, 2) + "\n");
  } catch {
    // best effort; the toggle still applies for this process
  }
}
