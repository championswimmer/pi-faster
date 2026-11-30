![pi-faster](https://raw.githubusercontent.com/championswimmer/pi-faster/main/assets/banner.png)

[![npm version](https://img.shields.io/npm/v/pi-faster?style=flat-square)](https://www.npmjs.com/package/pi-faster)
[![npm downloads](https://img.shields.io/npm/dm/pi-faster?style=flat-square)](https://www.npmjs.com/package/pi-faster)

A [pi](https://github.com/badlogic/pi-mono) extension that adds `/fast`: one toggle for provider fast mode (priority service tiers) on Anthropic, OpenAI, Gemini and Vertex AI. Roughly 2x faster output, at a higher price.

It only changes requests for models known to support fast mode. For any other model, `/fast on` does nothing.

## Install

```bash
pi install npm:pi-faster
```

## Why use it

- One command, `/fast`, for fast mode across Anthropic, OpenAI, Gemini and Vertex AI.
- Roughly 2x faster output, at a higher price.
- Only touches requests for models known to support fast mode; other models are left alone.
- Pauses itself for 10 minutes after a rate-limit or billing failure, so retries run at normal speed.
- Rules live in an editable `fast-config.json`.

## How to use

```text
/fast          toggle
/fast on
/fast off
/fast status
```

Off by default. The setting is saved in `~/.pi/agent/pi-faster.json` (or `$PI_CODING_AGENT_DIR`).

If `pi-faster` is enabled in Subagent Manager's **Enabled extensions**, `/fast on` and `/fast off` in the main session also apply to the next eligible requests from already-running subagents in the same Pi process. Requests already sent aren't changed.

The footer shows `↯ fast` when fast mode is on and the current model supports it, and `fast: paused` while it is paused after a failed request (see below). Otherwise it shows nothing.

## What it sends

| Provider | Added to the request | Models |
|----------|----------------------|--------|
| Anthropic | `speed: "fast"` (plus beta `fast-mode-2026-02-01` on `claude-opus-5`) | `claude-opus-5`, `claude-opus-5-5`, `claude-fable-5-2`, `claude-mythos-5-2` |
| OpenAI, Azure, Codex | `service_tier: "priority"` | GPT, o-series, codex |
| Gemini API | `config.serviceTier: "priority"` | `gemini-*` |
| Vertex AI | header `X-Vertex-AI-LLM-Shared-Request-Type: priority` | `gemini-*` |

Anything not listed (including Bedrock) is left alone. Values already set on a request are never overridden.

The exact rules live in [`fast-config.json`](fast-config.json), which ships with the extension. Each rule matches on API, provider and model regex, and lists what to inject. The first match wins. Edit it to add models.

## Warnings

- `/fast on` says fast mode is on and costs more. On a model without fast mode it says so and suggests switching. Switching to a supported model while on repeats the cost note.
- Toggling warns that the prompt cache will be missed once, if context is above 10k tokens (`cacheWarnTokens` in the config).
- If a fast request fails with 402, 403, 429 or 529, fast mode pauses for 10 minutes so retries run at normal speed. `/fast` clears the pause.

## Caveats

- Fast mode costs more (about 2x on OpenAI and Gemini, premium rates on Anthropic). pi's cost display may still show the standard rate.
- Not implemented on purpose: OpenAI "ultrafast", Anthropic's legacy Priority Tier, Bedrock.

## Development

```bash
npm install
npm run check
npm run build   # emits dist/
npm test
```

## License

MIT

## Check out my other Pi extensions

- [![pi-background-monitor](https://img.shields.io/badge/🖥️_pi--background--monitor-lightgrey?style=flat-square)](https://github.com/championswimmer/pi-background-monitor) — Dedicated tmux background job monitoring.
- [![pi-cache-graph](https://img.shields.io/badge/📊_pi--cache--graph-orange?style=flat-square)](https://github.com/championswimmer/pi-cache-graph) — Real-time prompt cache hit rates and token metrics.
- [![pi-checklist](https://img.shields.io/badge/✅_pi--checklist-teal?style=flat-square)](https://github.com/championswimmer/pi-checklist) — Session task checklist with dependencies and a TUI renderer.
- [![pi-context-decisions](https://img.shields.io/badge/🧠_pi--context--decisions-indigo?style=flat-square)](https://github.com/championswimmer/pi-context-decisions) — Selects relevant skills and optionally filters tools for each task.
- [![pi-context-prune](https://img.shields.io/badge/✂️_pi--context--prune-green?style=flat-square)](https://github.com/championswimmer/pi-context-prune) — Prunes verbose tool outputs from context while preserving history.
- [![pi-context-usage](https://img.shields.io/badge/🪟_pi--context--usage-purple?style=flat-square)](https://github.com/championswimmer/pi-context-usage) — Dot-grid visualization of context window token usage.
- [![pi-faster](https://img.shields.io/badge/🚀_pi--faster-red?style=flat-square)](https://github.com/championswimmer/pi-faster) — Toggle provider fast mode (priority tier) with `/fast`.
- [![pi-gauge](https://img.shields.io/badge/⚡_pi--gauge-yellow?style=flat-square)](https://github.com/championswimmer/pi-gauge) — Live tokens/sec and TTFT in the status bar.
- [![pi-subagent-manager](https://img.shields.io/badge/🤖_pi--subagent--manager-blue?style=flat-square)](https://github.com/championswimmer/pi-subagent-manager) — Delegate work to parallel subagents and monitor their progress.
