/**
 * pi-faster — `/fast` toggles provider "fast mode" (priority service tier).
 * See fast.ts for exactly what is injected into each provider's request.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { applyFast, cacheWarnTokens, isEligible } from "./fast.js";
import { loadEnabled, saveEnabled } from "./settings.js";

const STATUS_KEY = "pi-faster";
const COST_NOTE = "Fast mode is on. Requests will cost more.";
const COOLDOWN_MS = 10 * 60 * 1000;

export default function piFaster(pi: ExtensionAPI) {
  let enabled = loadEnabled();
  let cooldownUntil = 0;
  let lastInjected = false;

  const refresh = (ctx: ExtensionContext) => {
    if (!ctx.hasUI) return;
    // Indicator only for models with a known fast tier; otherwise no effect at all.
    if (!enabled || !ctx.model || !isEligible(ctx.model)) return ctx.ui.setStatus(STATUS_KEY, undefined);
    ctx.ui.setStatus(STATUS_KEY, Date.now() < cooldownUntil ? "fast: paused" : "↯ fast");
  };

  pi.on("session_start", (_e, ctx) => refresh(ctx));
  pi.on("model_select", (_e, ctx) => {
    refresh(ctx);
    // Fast mode already on and the user moved to a model that supports it: remind about cost.
    if (enabled && ctx.hasUI && ctx.model && isEligible(ctx.model)) ctx.ui.notify(COST_NOTE, "info");
  });

  pi.on("before_provider_request", (event, ctx) => {
    lastInjected = false;
    if (!enabled || Date.now() < cooldownUntil || !ctx.model) return undefined;
    const next = applyFast(event.payload, ctx.model);
    if (next === undefined) return undefined;
    lastInjected = true;
    return next;
  });

  // Anthropic/Gemini return errors (not silent downgrades) when fast mode is
  // unavailable (no credits, not provisioned, rate limit). Pause injection.
  pi.on("after_provider_response", (event, ctx) => {
    if (!lastInjected || event.status < 400) return;
    if (![402, 403, 429, 529].includes(event.status)) return;
    lastInjected = false;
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
        say(`Fast mode: ${enabled ? "on" : "off"}`);
        return;
      }
      const wasEnabled = enabled;
      enabled = arg === "on" ? true : arg === "off" ? false : !enabled;
      cooldownUntil = 0;
      saveEnabled(enabled);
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
