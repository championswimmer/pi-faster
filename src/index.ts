/**
 * pi-faster — `/fast` toggles provider "fast mode" (priority service tier).
 * See fast.ts for exactly what is injected into each provider's request.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { applyFast, cacheWarnTokens, isEligible } from "./fast.js";
import { liveSettings } from "./settings.js";

const STATUS_KEY = "pi-faster";
const COST_NOTE = "Fast mode is on. Requests will cost more.";
const COOLDOWN_MS = 10 * 60 * 1000;

export default function piFaster(pi: ExtensionAPI) {
  const settings = liveSettings();
  let cooldownUntil = 0;
  let cooldownRevision = settings.revision;
  let injectedRevision: number | undefined;
  const isPaused = () => cooldownRevision === settings.revision && Date.now() < cooldownUntil;

  const refresh = (ctx: ExtensionContext) => {
    if (!ctx.hasUI) return;
    // Indicator only for models with a known fast tier; otherwise no effect at all.
    if (!settings.enabled || !ctx.model || !isEligible(ctx.model)) return ctx.ui.setStatus(STATUS_KEY, undefined);
    ctx.ui.setStatus(STATUS_KEY, isPaused() ? "fast: paused" : "↯ fast");
  };

  pi.on("session_start", (_e, ctx) => refresh(ctx));
  pi.on("model_select", (_e, ctx) => {
    refresh(ctx);
    // Fast mode already on and the user moved to a model that supports it: remind about cost.
    if (settings.enabled && ctx.hasUI && ctx.model && isEligible(ctx.model)) ctx.ui.notify(COST_NOTE, "info");
  });

  pi.on("before_provider_request", (event, ctx) => {
    injectedRevision = undefined;
    if (!settings.enabled || isPaused() || !ctx.model) return undefined;
    const next = applyFast(event.payload, ctx.model);
    if (next === undefined) return undefined;
    injectedRevision = settings.revision;
    return next;
  });

  // Anthropic/Gemini return errors (not silent downgrades) when fast mode is
  // unavailable (no credits, not provisioned, rate limit). Pause injection.
  pi.on("after_provider_response", (event, ctx) => {
    if (injectedRevision !== settings.revision) return;
    injectedRevision = undefined;
    if (![402, 403, 429, 529].includes(event.status)) return;
    cooldownRevision = settings.revision;
    cooldownUntil = Date.now() + COOLDOWN_MS;
    refresh(ctx);
    if (ctx.hasUI)
      ctx.ui.notify(
        `Fast mode request failed (HTTP ${event.status}); paused for 10 min. Retry will run at standard speed.`,
        "warning",
      );
  });

  pi.registerCommand("fast", {
    description: "Toggle fast mode (priority tier): /fast [on|off|status]",
    getArgumentCompletions: (prefix: string) =>
      ["on", "off", "status"].filter((v) => v.startsWith(prefix)).map((v) => ({ value: v, label: v })),
    handler: async (args: string, ctx: ExtensionContext) => {
      const arg = (args ?? "").trim().toLowerCase();
      const say = (m: string) => { if (ctx.hasUI) ctx.ui.notify(m, "info"); };
      if (arg === "status") {
        say(`Fast mode: ${settings.enabled ? "on" : "off"}`);
        return;
      }
      const wasEnabled = settings.enabled;
      const enabled = arg === "on" ? true : arg === "off" ? false : !wasEnabled;
      settings.setEnabled(enabled);
      refresh(ctx);
      if (!ctx.hasUI) return;
      const m = ctx.model;
      const applies = m ? isEligible(m) : false;
      if (!enabled) ctx.ui.notify("Fast mode off.", "info");
      else if (applies) ctx.ui.notify(COST_NOTE, "info");
      else ctx.ui.notify("Fast mode on, but this model has no fast mode. Switch to a model that supports it.", "info");
      const tokens = ctx.getContextUsage()?.tokens ?? 0;
      if (enabled !== wasEnabled && applies && tokens > cacheWarnTokens())
        ctx.ui.notify(
          `Heads up: your context is already ~${Math.round(tokens / 1000)}k tokens. Switching fast mode ${enabled ? "on" : "off"} will miss the prompt cache on the next request, so it will be slower and costlier once.`,
          "warning",
        );
    },
  });
}
