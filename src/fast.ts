/**
 * Pure payload transforms for fast mode. No pi imports, so it is unit-testable.
 *
 * What gets injected, per provider API (see README):
 *  - anthropic-messages (provider "anthropic"): `speed: "fast"` (+ beta header
 *    `fast-mode-2026-02-01` on Opus 5 only). Allowlisted models only: the API
 *    returns 400 for unsupported models instead of downgrading.
 *  - openai-responses / azure-openai-responses / openai-codex-responses:
 *    `service_tier: "priority"` (what Codex `/fast` sends on the wire).
 *  - openai-completions (provider "openai" only): `service_tier: "priority"`.
 *  - google-generative-ai (Gemini API): `config.serviceTier: "priority"`.
 *  - google-vertex: header `X-Vertex-AI-LLM-Shared-Request-Type: priority`
 *    in `config.httpOptions.headers` (Priority PayGo; spills over from
 *    Provisioned Throughput, so we deliberately omit `Request-Type: shared`).
 */

export const ANTHROPIC_FAST_BETA = "fast-mode-2026-02-01";
export const VERTEX_TIER_HEADER = "X-Vertex-AI-LLM-Shared-Request-Type";

export interface ModelRef {
  api?: string;
  provider?: string;
  id?: string;
}

const OPENAI_RESPONSES_APIS = new Set([
  "openai-responses",
  "azure-openai-responses",
  "openai-codex-responses",
]);

/** Ids only, ignoring provider prefixes / date suffixes. */
function bareId(id: string | undefined): string {
  return (id ?? "").toLowerCase().replace(/^.*\//, "");
}

/** GA fast-mode models on the Claude API (no beta header needed). */
const ANTHROPIC_GA = /^claude-(opus-5-5|fable-5-2|mythos-5-2)(?![\d])/;
/** Research-preview model: exactly claude-opus-5, never claude-opus-5-5. */
const ANTHROPIC_BETA = /^claude-opus-5(?:-\d{8})?$/;

export function anthropicFastKind(id: string | undefined): "ga" | "beta" | undefined {
  const b = bareId(id);
  if (ANTHROPIC_GA.test(b)) return "ga";
  if (ANTHROPIC_BETA.test(b)) return "beta";
  return undefined;
}

function isGemini(id: string | undefined): boolean {
  return /^gemini-/.test(bareId(id));
}

const OPENAI_PROVIDERS = new Set(["openai", "openai-codex", "azure-openai-responses"]);

function isOpenAiPriorityModel(provider: string | undefined, id: string | undefined): boolean {
  if (!provider || !OPENAI_PROVIDERS.has(provider)) return false; // not OpenRouter/Copilot/etc.
  const b = bareId(id);
  return /^(gpt-|o\d|codex)/.test(b) && !/^gpt-(oss|image)/.test(b);
}

export type Strategy =
  | "anthropic"
  | "openai-tier"
  | "gemini-tier"
  | "vertex-header";

/** Which strategy (if any) applies for this API/provider/model combination. */
export function strategyFor(m: ModelRef): Strategy | undefined {
  const { api, provider, id } = m;
  if (api === "anthropic-messages")
    return provider === "anthropic" && anthropicFastKind(id) ? "anthropic" : undefined;
  if (api && OPENAI_RESPONSES_APIS.has(api))
    return isOpenAiPriorityModel(provider, id) ? "openai-tier" : undefined;
  if (api === "openai-completions")
    return provider === "openai" && isOpenAiPriorityModel(provider, id) ? "openai-tier" : undefined;
  if (api === "google-generative-ai") return isGemini(id) ? "gemini-tier" : undefined;
  if (api === "google-vertex") return isGemini(id) ? "vertex-header" : undefined;
  return undefined;
}

export function isEligible(m: ModelRef): boolean {
  return strategyFor(m) !== undefined;
}

/**
 * Returns a new payload with fast mode applied, or undefined when nothing
 * should change. `model` describes the *active* model (api/provider); the
 * payload's own `model` field wins for the id check, since compaction or
 * summaries may use a different model.
 */
export function applyFast(payload: unknown, model: ModelRef): unknown | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const p = payload as Record<string, any>;
  const id = typeof p.model === "string" ? p.model : model.id;
  const strategy = strategyFor({ ...model, id });
  if (!strategy) return undefined;
  // Payload shape must match the active api (compaction etc. may differ).
  if (strategy === "anthropic" && !Array.isArray(p.messages)) return undefined;
  if ((strategy === "gemini-tier" || strategy === "vertex-header") && !("contents" in p)) return undefined;

  switch (strategy) {
    case "anthropic": {
      if (p.speed !== undefined) return undefined;
      const next: Record<string, any> = { ...p, speed: "fast" };
      if (anthropicFastKind(id) === "beta") {
        const betas: string[] = Array.isArray(p.betas) ? p.betas : [];
        if (!betas.includes(ANTHROPIC_FAST_BETA)) next.betas = [...betas, ANTHROPIC_FAST_BETA];
      }
      return next;
    }
    case "openai-tier":
      if (p.service_tier !== undefined && p.service_tier !== null) return undefined; // respect user's flex etc.
      return { ...p, service_tier: "priority" };
    case "gemini-tier": {
      const config = (p.config ?? {}) as Record<string, any>;
      if (config.serviceTier !== undefined) return undefined;
      return { ...p, config: { ...config, serviceTier: "priority" } };
    }
    case "vertex-header": {
      const config = (p.config ?? {}) as Record<string, any>;
      const httpOptions = (config.httpOptions ?? {}) as Record<string, any>;
      const headers = (httpOptions.headers ?? {}) as Record<string, string>;
      if (Object.keys(headers).some((k) => k.toLowerCase() === VERTEX_TIER_HEADER.toLowerCase())) return undefined;
      return {
        ...p,
        config: {
          ...config,
          httpOptions: { ...httpOptions, headers: { ...headers, [VERTEX_TIER_HEADER]: "priority" } },
        },
      };
    }
  }
}
