/**
 * Data-driven payload transforms for fast mode. The rules live in
 * ../fast-config.json (which request field, for which api/provider/model).
 * No pi imports, so it is unit-testable.
 */
import { readFileSync } from "node:fs";

export const ANTHROPIC_FAST_BETA = "fast-mode-2026-02-01";
export const VERTEX_TIER_HEADER = "X-Vertex-AI-LLM-Shared-Request-Type";

export interface ModelRef {
  api?: string;
  provider?: string;
  id?: string;
}

export type Op =
  | { op: "set"; path: string; value: unknown }
  | { op: "append"; path: string; values: unknown[] }
  | { op: "setHeader"; path: string; name: string; value: string };

export interface Rule {
  id: string;
  description?: string;
  apis: string[];
  providers?: string[];
  models: string[];
  excludeModels?: string[];
  requires?: string[];
  inject: Op[];
}

export interface FastConfig {
  cacheWarnTokens: number;
  rules: Rule[];
}

export const DEFAULT_CONFIG_URL = new URL("../fast-config.json", import.meta.url);

export function loadConfig(file: string | URL = DEFAULT_CONFIG_URL): FastConfig {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  return { cacheWarnTokens: raw.cacheWarnTokens ?? 10000, rules: raw.rules ?? [] };
}

let cached: FastConfig | undefined;
function config(): FastConfig {
  return (cached ??= loadConfig());
}
/** Test hook. */
export function setConfig(c: FastConfig | undefined): void {
  cached = c;
}
export function cacheWarnTokens(): number {
  return config().cacheWarnTokens;
}

/** Id without any "provider/" or "models/" prefix, lowercased. */
function bareId(id: string | undefined): string {
  return (id ?? "").toLowerCase().replace(/^.*\//, "");
}

function matchRule(rule: Rule, m: ModelRef): boolean {
  if (!m.api || !rule.apis.includes(m.api)) return false;
  if (rule.providers && !(m.provider && rule.providers.includes(m.provider))) return false;
  const id = bareId(m.id);
  if (!rule.models.some((re) => new RegExp(re, "i").test(id))) return false;
  if (rule.excludeModels?.some((re) => new RegExp(re, "i").test(id))) return false;
  return true;
}

export function findRule(m: ModelRef): Rule | undefined {
  return config().rules.find((r) => matchRule(r, m));
}

/** Rule id that applies to this api/provider/model, if any. */
export function strategyFor(m: ModelRef): string | undefined {
  return findRule(m)?.id;
}

export function isEligible(m: ModelRef): boolean {
  return findRule(m) !== undefined;
}

type Obj = Record<string, any>;

/** Copy-on-write set of a dotted path; returns the new root. */
function withPath(root: Obj, path: string[], update: (cur: unknown) => unknown): Obj {
  const [head, ...rest] = path;
  const cur = root[head];
  if (rest.length === 0) return { ...root, [head]: update(cur) };
  const child = cur && typeof cur === "object" && !Array.isArray(cur) ? (cur as Obj) : {};
  return { ...root, [head]: withPath(child, rest, update) };
}

function getPath(root: Obj, path: string[]): unknown {
  let cur: any = root;
  for (const k of path) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = cur[k];
  }
  return cur;
}

function applyOp(p: Obj, op: Op): Obj {
  const path = op.path.split(".");
  switch (op.op) {
    case "set":
      return getPath(p, path) == null ? withPath(p, path, () => op.value) : p;
    case "append":
      return withPath(p, path, (cur) => {
        const arr = Array.isArray(cur) ? cur : [];
        return [...arr, ...op.values.filter((v) => !arr.includes(v))];
      });
    case "setHeader": {
      const headers = getPath(p, path);
      if (
        headers &&
        typeof headers === "object" &&
        Object.keys(headers).some((k) => k.toLowerCase() === op.name.toLowerCase())
      )
        return p;
      return withPath(p, path, (cur) => ({ ...((cur as Obj) ?? {}), [op.name]: op.value }));
    }
  }
}

/**
 * Returns a new payload with fast mode applied, or undefined when nothing
 * should change. `model` is the active model (api/provider); the payload's own
 * `model` field wins for the id match (compaction/summaries may differ).
 */
export function applyFast(payload: unknown, model: ModelRef): unknown | undefined {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return undefined;
  const p = payload as Obj;
  const id = typeof p.model === "string" ? p.model : model.id;
  const rule = findRule({ ...model, id });
  if (!rule) return undefined;
  if (rule.requires?.some((k) => !(k in p))) return undefined;
  let next: Obj = p;
  for (const op of rule.inject) next = applyOp(next, op);
  return next === p ? undefined : next;
}
