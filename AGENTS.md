# AGENTS.md — pi-faster

## Overview

This is a **pi extension** that adds `/fast [on|off|status]`, a toggle that injects each provider's fast mode / priority service tier into outgoing requests via pi's `before_provider_request` hook.

## Repository Structure

```text
.
├── AGENTS.md
├── CHANGELOG.md
├── LICENSE
├── README.md
├── package.json
├── tsconfig.json
├── src/
│   ├── index.ts      # Extension entry: /fast command, footer status, hooks, cooldown
│   ├── fast.ts       # Pure payload transforms and model eligibility (no pi imports)
│   └── settings.ts   # Persistence of { enabled } in <agentDir>/pi-faster.json
└── tests/            # node --test unit tests
```

## Key Files

### `src/index.ts`
- registers `/fast` with `on|off|status` completions; no argument toggles
- `before_provider_request`: calls `applyFast()` for the active model and returns the new payload
- `after_provider_response`: on HTTP 400/402/403/404/429/529 for an injected request, pauses injection for 10 minutes and notifies
- footer status key `pi-faster`: `↯ fast` or `fast: paused` on eligible models only; cleared when off or on ineligible models (no `n/a` state); refreshed on `session_start`, `model_select`, and toggle

### `src/fast.ts`
Pure functions, unit-testable:
- `strategyFor(model)` picks `anthropic`, `openai-tier`, `gemini-tier`, or `vertex-header` from api/provider/id
- `anthropicFastKind(id)` returns `ga` (opus-5-5, fable-5-2, mythos-5-2) or `beta` (exactly claude-opus-5, adds beta `fast-mode-2026-02-01`)
- `applyFast(payload, model)` returns a new payload or `undefined` when nothing should change; never overrides existing values
- `isEligible(model)` drives the footer indicator

### `src/settings.ts`
Reads/writes `<agentDir>/pi-faster.json` (`PI_CODING_AGENT_DIR` or `~/.pi/agent`). Best effort; missing/invalid file means off.

## Development

```bash
pi -e ./src/index.ts   # load directly
/fast status
npm run check
npm test
```

## Architecture Notes

- **No build step** — pi loads `.ts` directly; imports use `.js` suffixes
- **Keep `fast.ts` pure** — no pi imports, so tests need no mocking
- **Allowlist only** — Anthropic returns 400 for unsupported models rather than downgrading, so unknown models are never modified
- **Vertex omits `Request-Type: shared`** on purpose so Provisioned Throughput is consumed first
- **Not implemented, deliberately**: OpenAI "ultrafast", Bedrock, and Anthropic's legacy Priority Tier (`service_tier` auto/standard_only)
- When changing supported models or payload shapes, update `fast.ts` header comment, the README table, and CHANGELOG together
