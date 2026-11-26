# pi-faster

[![npm](https://img.shields.io/npm/v/pi-faster.svg)](https://www.npmjs.com/package/pi-faster)

[![pi-background-monitor](https://img.shields.io/badge/pi--background--monitor-tmux%20job%20monitor-blue?logo=github)](https://github.com/championswimmer/pi-background-monitor)
[![pi-cache-graph](https://img.shields.io/badge/pi--cache--graph-cache%20stats-blue?logo=github)](https://github.com/championswimmer/pi-cache-graph)
[![pi-checklist](https://img.shields.io/badge/pi--checklist-task%20checklist-blue?logo=github)](https://github.com/championswimmer/pi-checklist)
[![pi-context-decisions](https://img.shields.io/badge/pi--context--decisions-skill%20filtering-blue?logo=github)](https://github.com/championswimmer/pi-context-decisions)
[![pi-context-prune](https://img.shields.io/badge/pi--context--prune-context%20pruning-blue?logo=github)](https://github.com/championswimmer/pi-context-prune)
[![pi-context-usage](https://img.shields.io/badge/pi--context--usage-context%20usage-blue?logo=github)](https://github.com/championswimmer/pi-context-usage)
[![pi-gh-footer](https://img.shields.io/badge/pi--gh--footer-PR%20status-blue?logo=github)](https://github.com/championswimmer/pi-gh-footer)
[![pi-subagent-manager](https://img.shields.io/badge/pi--subagent--manager-subagent%20threads-blue?logo=github)](https://github.com/championswimmer/pi-subagent-manager)

A [pi](https://github.com/badlogic/pi-mono) extension that adds `/fast`: one toggle for provider fast mode (priority service tiers) on Anthropic, OpenAI, Gemini and Vertex AI. Roughly 2x faster output, at a higher price.

It only changes requests for models known to support fast mode. For any other model, `/fast on` does nothing.

## Install

```bash
pi install npm:pi-faster
```

## Usage

```text
/fast          toggle
/fast on
/fast off
/fast status
```

Off by default. The setting is saved in `~/.pi/agent/pi-faster.json` (or `$PI_CODING_AGENT_DIR`).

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
