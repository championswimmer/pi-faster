# pi-faster

A [pi](https://github.com/badlogic/pi-mono) extension that adds `/fast`, a toggle for provider "fast mode" (priority service tiers) on Anthropic, OpenAI, Gemini and Vertex AI.

When enabled, pi-faster adds the right fast/priority field to each outgoing request for models that support it. Requests for other models are left untouched.

## Install

```bash
pi install git:github.com/championswimmer/pi-faster
```

Or load directly while developing: `pi -e ./src/index.ts`.

## Usage

```text
/fast          # toggle
/fast on
/fast off
/fast status
```

The setting persists in `<agentDir>/pi-faster.json` (default `~/.pi/agent/pi-faster.json`, or `$PI_CODING_AGENT_DIR`). It is off by default.

### Footer indicator

| Indicator | Meaning |
|-----------|---------|
| `↯ fast` | Fast mode is on and the current model is supported |
| `fast: paused` | A fast request failed recently; injection is paused for 10 minutes |
| (nothing) | Fast mode is off, or the current model is not supported (requests unchanged, no visible effect) |

## What gets injected per provider

| Provider / API | Injected | Applies to |
|----------------|----------|------------|
| Anthropic (`anthropic-messages`, provider `anthropic`) | `speed: "fast"` plus beta `fast-mode-2026-02-01` | Beta header only for `claude-opus-5`. GA (no beta) for `claude-opus-5-5`, `claude-fable-5-2`, `claude-mythos-5-2`. Other models: nothing |
| OpenAI Responses, Azure Responses, Codex Responses | `service_tier: "priority"` | GPT / o-series / codex models |
| OpenAI Completions | `service_tier: "priority"` | Provider `openai` only, GPT / o-series models |
| Gemini API (`google-generative-ai`) | `config.serviceTier: "priority"` | `gemini-*` models |
| Vertex AI (`google-vertex`) | Header `X-Vertex-AI-LLM-Shared-Request-Type: priority` | `gemini-*` models |

Notes:

- Vertex: the `Request-Type` header is deliberately not sent, so Provisioned Throughput is used first and Priority PayGo only takes the overflow.
- Existing values win: if a request already sets `speed`, `service_tier` (e.g. `flex`), `config.serviceTier` or the Vertex header, pi-faster does not touch it.
- The payload's own `model` id is checked, so compaction or summary calls on a different model are handled correctly.

## Caveats

- **It costs more.** Anthropic fast mode is billed at premium pricing, OpenAI priority at roughly 2x, Gemini priority at roughly 1.75-2x. Check current provider pricing.
- **Prompt cache miss.** Switching speed (on or off) misses the prompt cache once.
- **Errors, not downgrades.** Anthropic returns an error rather than falling back when fast mode is unavailable (no credits, rate limit, overload). After a 400/402/403/404/429/529 on a fast request, pi-faster pauses for 10 minutes (`fast: paused`) so retries run at standard speed. Toggling `/fast` clears the pause.
- **Bedrock is unsupported.** Anthropic models via Bedrock are not modified.
- **OpenAI "ultrafast" is not implemented**, on purpose. Only `priority` is used.
- **Anthropic Priority Tier is unrelated.** The legacy `service_tier` `auto` / `standard_only` feature is a different capability and is not used.

## Development

```bash
npm install
npm run check   # tsc --noEmit
npm test        # node --test tests/*.test.ts
```

## License

MIT. Copyright (c) 2026 Arnav Gupta.

## Known limitation

pi's cost display doesn't know about injected tiers: Anthropic `speed:"fast"` and (for Completions/Azure/Codex) `service_tier` are billed at the premium rate by the provider, but pi may show standard-rate cost.

## Configuration: `fast-config.json`

What gets injected, and for which api/provider/model, is data, not code: see `fast-config.json` (shipped with the extension). Each rule has `apis`, optional `providers`, `models` (regexes on the model id), optional `excludeModels`, optional `requires` (payload keys that must exist), and `inject` ops (`set`, `append`, `setHeader`). The first matching rule wins. `cacheWarnTokens` (default 10000) sets the context size above which toggling warns about a prompt-cache miss.

## Warnings

- `/fast on` on a model without fast mode warns that it has no effect (requests stay unchanged).
- Toggling on or off while the context is above `cacheWarnTokens` warns that the next request will miss the prompt cache.
