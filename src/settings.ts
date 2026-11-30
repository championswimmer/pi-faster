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

// Main and child sessions can load separate copies of this module in the same Pi process.
const LIVE_SETTINGS = Symbol.for("pi-faster.live-settings");
type FastState = { enabled: boolean; revision: number };
const host = process as typeof process & { [LIVE_SETTINGS]?: Map<string, FastState> };

export function liveSettings(file = settingsPath()) {
  const byFile = (host[LIVE_SETTINGS] ??= new Map());
  const state = byFile.get(file) ?? { enabled: loadEnabled(file), revision: 0 };
  byFile.set(file, state);
  return {
    get enabled() { return state.enabled; },
    get revision() { return state.revision; },
    setEnabled(enabled: boolean) {
      state.enabled = enabled;
      state.revision++;
      saveEnabled(enabled, file);
    },
  };
}
