# AGENTS.md

pi extension that adds `/fast [on|off|status]`. When on, it injects each provider's fast/priority tier into outgoing requests, but only for models listed in `fast-config.json`.

## Layout

- `fast-config.json`: the data. `cacheWarnTokens` and `rules[]` (`id`, `apis`, optional `providers`, `models` regexes, optional `excludeModels`, optional `requires`, `inject` ops). First matching rule wins.
- `src/fast.ts`: pure logic, no pi imports. `loadConfig`, `findRule`, `strategyFor` (returns rule id), `isEligible`, `applyFast(payload, model)`.
- `src/index.ts`: pi wiring. `/fast` command, footer status, `before_provider_request` (applies `applyFast`), `after_provider_response` (10 min pause on 402/403/429/529 after an injected request), warnings.
- `src/settings.ts`: persists `{enabled}` to `<agentDir>/pi-faster.json`.
- `tests/fast.test.ts`: `node --test`.

## Inject ops

- `set`: only if the path is absent or null.
- `append`: merges unique values into an array.
- `setHeader`: case-insensitive name, never overwrites.

`applyFast` is copy-on-write and returns `undefined` when nothing changed. It matches on the payload's `model` field first, then `model.id`.

## Rules to keep

- Allowlist only. Anthropic errors on unsupported models instead of downgrading, so never inject for unknown ones.
- Keep `fast.ts` free of pi imports so tests need no mocks.
- Vertex: send only `Shared-Request-Type: priority`, never `Request-Type: shared`, so Provisioned Throughput is used first.
- Not supported on purpose: OpenAI ultrafast, Anthropic legacy `service_tier` auto/standard_only, Bedrock.
- `claude-opus-5` and `claude-opus-5-5` are different models; regexes must not confuse them.
- Source is `src/*.ts`; `npm run build` emits `dist/*.js`, which is what `pi.extensions` points at (not committed, built on publish). Keep relative imports with `.js` suffixes.

## Changing supported models

Edit `fast-config.json`, add a test in `tests/fast.test.ts`, and update the README table.

## Commands

```bash
npm run check   # tsc --noEmit
npm test
npm run build && pi -e ./dist/index.js
```

## Releasing

Follow [`.agents/skills/release/SKILL.md`](.agents/skills/release/SKILL.md). Commits follow Conventional Commits (`feat:`, `fix:`, `docs:`...); `cliff.toml` turns them into the changelog. To release: `npm version <major|minor|patch> -m "chore: release v%s"` and `git push --atomic origin main "$TAG"`. The `Release` workflow tests, publishes to npm (trusted publishing), creates or updates the GitHub release with git-cliff notes, and commits the regenerated `CHANGELOG.md` to `main`. Do not edit `CHANGELOG.md` by hand.
