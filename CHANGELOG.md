# Changelog

All notable changes to this project are documented here.

## [0.1.0] - 2026-11-26

### Added
- `/fast [on|off|status]` command to toggle provider fast mode; the setting persists in `<agentDir>/pi-faster.json`.
- Footer indicator: `↯ fast` or `fast: paused` (cooldown) on supported models; nothing is shown for unsupported models.
- Anthropic: `speed: "fast"` for claude-opus-5 (with beta `fast-mode-2026-02-01`) and GA models opus-5-5, fable-5-2, mythos-5-2.
- OpenAI: `service_tier: "priority"` for responses, Azure responses, Codex responses and completions (provider `openai` only).
- Gemini API: `config.serviceTier: "priority"`.
- Vertex AI: `X-Vertex-AI-LLM-Shared-Request-Type: priority` header.
- 10-minute pause after HTTP 400/402/403/404/429/529 on a fast-mode request.
