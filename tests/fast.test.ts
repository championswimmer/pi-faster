import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyFast, strategyFor, isEligible, ANTHROPIC_FAST_BETA, VERTEX_TIER_HEADER } from "../src/fast.ts";
import { loadEnabled, saveEnabled } from "../src/settings.ts";

const anth = (id: string, provider = "anthropic") => ({ api: "anthropic-messages", provider, id });
const BETA = "fast-mode-2026-02-01";
const H = "X-Vertex-AI-LLM-Shared-Request-Type";

test("constants", () => {
  assert.equal(ANTHROPIC_FAST_BETA, BETA);
  assert.equal(VERTEX_TIER_HEADER, H);
});

test("anthropic GA models get speed:fast and no beta", () => {
  for (const id of ["claude-opus-5-5", "claude-fable-5-2", "claude-mythos-5-2", "claude-opus-5-5-20260101"]) {
    assert.equal(strategyFor(anth(id)), "anthropic", id);
    const out: any = applyFast({ messages: [], model: id, max_tokens: 5 }, anth(id));
    assert.equal(out.speed, "fast", id);
    assert.equal(out.betas, undefined, id);
    assert.equal(out.max_tokens, 5);
  }
});

test("anthropic GA does not clobber existing betas", () => {
  const out: any = applyFast({ messages: [], model: "claude-opus-5-5", betas: ["x"] }, anth("claude-opus-5-5"));
  assert.deepEqual(out.betas, ["x"]);
});

test("anthropic opus-5 beta models get beta header appended", () => {
  for (const id of ["claude-opus-5", "claude-opus-5-20260301"]) {
    assert.equal(strategyFor(anth(id)), "anthropic", id);
    const out: any = applyFast({ messages: [], model: id }, anth(id));
    assert.equal(out.speed, "fast");
    assert.deepEqual(out.betas, [BETA]);
  }
});

test("anthropic beta keeps existing betas, no duplicate", () => {
  const m = anth("claude-opus-5");
  const out: any = applyFast({ messages: [], model: "claude-opus-5", betas: ["a", "b"] }, m);
  assert.deepEqual(out.betas, ["a", "b", BETA]);
  const out2: any = applyFast({ messages: [], model: "claude-opus-5", betas: ["a", BETA] }, m);
  assert.deepEqual(out2.betas, ["a", BETA]);
  assert.equal(out2.speed, "fast");
});

test("anthropic unsupported models unchanged", () => {
  for (const id of [
    "claude-sonnet-4-5", "claude-sonnet-5", "claude-haiku-4-5", "claude-opus-4-1", "claude-opus-4-5",
    "claude-opus-4-8", "claude-opus-4-8-20260101", "claude-opus-5-50", "claude-opus-5-foo",
  ]) {
    assert.equal(strategyFor(anth(id)), undefined, id);
    assert.equal(applyFast({ messages: [], model: id }, anth(id)), undefined, id);
    assert.equal(isEligible(anth(id)), false);
  }
});

test("anthropic non-anthropic providers unchanged", () => {
  for (const provider of ["amazon-bedrock", "bedrock", "other", "google-vertex"]) {
    const m = anth("claude-opus-5-5", provider);
    assert.equal(strategyFor(m), undefined, provider);
    assert.equal(applyFast({ messages: [], model: "claude-opus-5-5" }, m), undefined, provider);
  }
});

test("anthropic existing speed respected", () => {
  assert.equal(applyFast({ messages: [], model: "claude-opus-5-5", speed: "standard" }, anth("claude-opus-5-5")), undefined);
  // existing speed kept, but opus-5 still needs the beta header
  const o: any = applyFast({ messages: [], model: "claude-opus-5", speed: "fast" }, anth("claude-opus-5"));
  assert.equal(o.speed, "fast");
  assert.deepEqual(o.betas, [BETA]);
});

test("openai responses/azure/codex get service_tier priority", () => {
  for (const api of ["openai-responses", "azure-openai-responses", "openai-codex-responses"]) {
    const m = { api, provider: "openai", id: "gpt-5" };
    assert.equal(strategyFor(m), "openai-tier", api);
    const out: any = applyFast({ model: "gpt-5", input: [] }, m);
    assert.equal(out.service_tier, "priority");
    assert.deepEqual(out.input, []);
  }
});

test("openai existing service_tier kept; null is overridden", () => {
  const m = { api: "openai-responses", provider: "openai", id: "gpt-5" };
  assert.equal(applyFast({ model: "gpt-5", service_tier: "flex" }, m), undefined);
  assert.equal(applyFast({ model: "gpt-5", service_tier: "priority" }, m), undefined);
  const out: any = applyFast({ model: "gpt-5", service_tier: null }, m);
  assert.equal(out.service_tier, "priority");
});

test("openai non-gpt id unchanged", () => {
  for (const api of ["openai-responses", "azure-openai-responses", "openai-codex-responses", "openai-completions"]) {
    const m = { api, provider: "openai", id: "llama-3" };
    assert.equal(strategyFor(m), undefined, api);
    assert.equal(applyFast({ model: "llama-3" }, m), undefined, api);
  }
  for (const id of ["o3", "codex-mini", "openai/gpt-5"]) {
    assert.equal(strategyFor({ api: "openai-responses", provider: "openai", id }), "openai-tier", id);
  }
});

test("openai-completions only for provider openai", () => {
  assert.equal(strategyFor({ api: "openai-completions", provider: "openai", id: "gpt-5" }), "openai-tier");
  const out: any = applyFast({ model: "gpt-5" }, { api: "openai-completions", provider: "openai", id: "gpt-5" });
  assert.equal(out.service_tier, "priority");
  for (const provider of ["openrouter", "groq", "ollama"]) {
    const m = { api: "openai-completions", provider, id: "gpt-5" };
    assert.equal(strategyFor(m), undefined, provider);
    assert.equal(applyFast({ model: "gpt-5" }, m), undefined, provider);
  }
});

test("google-generative-ai sets config.serviceTier", () => {
  const m = { api: "google-generative-ai", provider: "google", id: "gemini-3-pro" };
  assert.equal(strategyFor(m), "gemini-tier");
  const out: any = applyFast({ contents: [], model: "gemini-3-pro", config: { temperature: 1 } }, m);
  assert.deepEqual(out.config, { temperature: 1, serviceTier: "priority" });
  const out2: any = applyFast({ contents: [], model: "gemini-3-pro" }, m);
  assert.deepEqual(out2.config, { serviceTier: "priority" });
  assert.equal(applyFast({ contents: [], model: "gemini-3-pro", config: { serviceTier: "standard" } }, m), undefined);
  assert.equal(strategyFor({ ...m, id: "gpt-5" }), undefined);
  assert.equal(strategyFor({ ...m, id: "models/gemini-2.5-pro" }), "gemini-tier");
});

test("google-vertex sets priority header, preserves headers, no Request-Type", () => {
  const m = { api: "google-vertex", provider: "google-vertex", id: "gemini-3-pro" };
  assert.equal(strategyFor(m), "vertex-header");
  const out: any = applyFast(
    { contents: [], model: "gemini-3-pro", config: { temperature: 1, httpOptions: { timeout: 5, headers: { "X-Foo": "bar" } } } },
    m,
  );
  assert.equal(out.config.temperature, 1);
  assert.equal(out.config.httpOptions.timeout, 5);
  assert.deepEqual(out.config.httpOptions.headers, { "X-Foo": "bar", [H]: "priority" });
  assert.equal("X-Vertex-AI-LLM-Request-Type" in out.config.httpOptions.headers, false);
  const bare: any = applyFast({ contents: [], model: "gemini-3-pro" }, m);
  assert.deepEqual(bare.config.httpOptions.headers, { [H]: "priority" });
  assert.deepEqual(Object.keys(bare.config.httpOptions.headers), [H]);
  assert.equal(JSON.stringify(bare).includes("Shared-Request-Type\":\"shared"), false);
  assert.equal(applyFast({ contents: [], model: "gemini-3-pro", config: { httpOptions: { headers: { [H]: "dedicated" } } } }, m), undefined);
});

test("bedrock and unknown apis => undefined", () => {
  const m = { api: "bedrock-converse-stream", provider: "amazon-bedrock", id: "anthropic.claude-opus-5-5" };
  assert.equal(strategyFor(m), undefined);
  assert.equal(applyFast({ modelId: m.id }, m), undefined);
  assert.equal(strategyFor({ api: "mystery", id: "gpt-5" }), undefined);
  assert.equal(strategyFor({}), undefined);
});

test("payload.model overrides model.id", () => {
  // active model unsupported, payload model supported
  const out: any = applyFast({ messages: [], model: "claude-opus-5-5" }, anth("claude-sonnet-4-5"));
  assert.equal(out.speed, "fast");
  // active model supported, payload model not
  assert.equal(applyFast({ messages: [], model: "claude-haiku-4-5" }, anth("claude-opus-5-5")), undefined);
  // payload model selects beta kind
  const o2: any = applyFast({ messages: [], model: "claude-opus-5" }, anth("claude-opus-5-5"));
  assert.deepEqual(o2.betas, [BETA]);
  // openai
  assert.equal(applyFast({ model: "llama" }, { api: "openai-responses", provider: "openai", id: "gpt-5" }), undefined);
  // no payload.model falls back to model.id
  assert.equal((applyFast({ messages: [] }, anth("claude-opus-5-5")) as any).speed, "fast");
});

test("input payload is not mutated", () => {
  const cases: [any, any][] = [
    [{ model: "claude-opus-5", betas: ["a"], messages: [{ r: 1 }] }, anth("claude-opus-5")],
    [{ model: "gpt-5", input: [1] }, { api: "openai-responses", provider: "openai", id: "gpt-5" }],
    [{ contents: [], model: "gemini-3-pro", config: { a: 1 } }, { api: "google-generative-ai", provider: "google", id: "gemini-3-pro" }],
    [{ contents: [], model: "gemini-3-pro", config: { httpOptions: { headers: { a: "b" } } } }, { api: "google-vertex", provider: "google-vertex", id: "gemini-3-pro" }],
  ];
  for (const [p, m] of cases) {
    const before = structuredClone(p);
    const out = applyFast(p, m);
    assert.notEqual(out, undefined);
    assert.notEqual(out, p);
    assert.deepEqual(p, before);
  }
});

test("non-object payload => undefined", () => {
  const m = anth("claude-opus-5-5");
  for (const p of [undefined, null, "str", 42, true]) assert.equal(applyFast(p, m), undefined);
});

test("settings load/save with temp file", () => {
  const dir = mkdtempSync(join(tmpdir(), "pi-faster-"));
  const file = join(dir, "nested", "pi-faster.json");
  assert.equal(loadEnabled(file), false);
  saveEnabled(true, file);
  assert.equal(existsSync(file), true);
  assert.equal(loadEnabled(file), true);
  saveEnabled(false, file);
  assert.equal(loadEnabled(file), false);
  const bad = join(dir, "bad.json");
  writeFileSync(bad, "{nope");
  assert.equal(loadEnabled(bad), false);
  writeFileSync(bad, JSON.stringify({ enabled: "yes" }));
  assert.equal(loadEnabled(bad), false);
});

test("shipped fast-config.json is valid and every rule is well-formed", async () => {
  const { loadConfig } = await import("../src/fast.ts");
  const c = loadConfig();
  assert.ok(c.cacheWarnTokens > 0);
  assert.ok(c.rules.length >= 6);
  for (const r of c.rules) {
    assert.ok(r.id && r.apis.length && r.models.length && r.inject.length, r.id);
    for (const re of [...r.models, ...(r.excludeModels ?? [])]) new RegExp(re, "i");
  }
});
