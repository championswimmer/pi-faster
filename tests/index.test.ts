import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Run the extension from source without requiring a build for npm test.
const src = new URL("../src/", import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith(src.href) && /^\.\/\w+\.js$/.test(specifier)) {
      const url = new URL(specifier.replace(/\.js$/, ".ts"), src);
      url.search = new URL(context.parentURL).search;
      return nextResolve(url.href, context);
    }
    return nextResolve(specifier, context);
  },
});
const { default: mainExtension } = await import("../src/index.ts");
// Simulate another extension loader evaluating its own copy of the module.
const { default: childExtension } = await import(new URL("index.ts?child", src).href) as typeof import("../src/index.ts");
hooks.deregister();

const headless = {
  hasUI: false,
  model: { id: "gpt-5", provider: "openai", api: "openai-responses" },
};

function session(install: typeof mainExtension) {
  const handlers = new Map<string, (event: unknown, ctx: typeof headless) => unknown>();
  let command!: (args: string, ctx: typeof headless) => Promise<void>;
  install({
    on(name: string, handler: (event: unknown, ctx: typeof headless) => unknown) {
      handlers.set(name, handler);
    },
    registerCommand(_name: string, { handler }: { handler: typeof command }) {
      command = handler;
    },
  } as unknown as ExtensionAPI);
  return {
    fast: (args: string) => command(args, headless),
    request: () => handlers.get("before_provider_request")!({ payload: {} }, headless),
    respond: (status: number) => handlers.get("after_provider_response")!({ status }, headless),
  };
}

test("main toggles affect the next request from already-running subagents", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "pi-faster-live-"));
  const previous = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = directory;
  t.after(() => {
    if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previous;
    rmSync(directory, { recursive: true, force: true });
  });
  const main = session(mainExtension);
  const first = session(childExtension);
  const second = session(childExtension);
  const priority = { service_tier: "priority" };

  assert.equal(first.request(), undefined);
  await main.fast("on");
  assert.deepEqual(first.request(), priority);
  assert.deepEqual(second.request(), priority);

  first.respond(429);
  assert.equal(first.request(), undefined);
  assert.deepEqual(second.request(), priority, "cooldown is local to the failing session");
  await main.fast("on");
  assert.deepEqual(first.request(), priority, "re-enabling clears the child's cooldown");
  await main.fast("off");
  assert.equal(first.request(), undefined);
  assert.equal(second.request(), undefined);

  await main.fast("on");
  assert.deepEqual(first.request(), priority, "a new toggle resets the previous cooldown");
  await main.fast("off");
  await main.fast("on");
  first.respond(429);
  assert.deepEqual(first.request(), priority, "an old response cannot pause a newer toggle");
});
