# Virutas

Client-side calculators and utilities for woodworkers. Each **Tool** solves one woodworking task and lives on its own page. There is no backend: everything runs in the browser and is deployed as a static site.

Before working on anything domain-related, read `GLOSSARY.md` and use its terms exactly (in code, tests, issues and UI copy). Respect the decisions in `docs/adr/`.

## Commands

Use `pnpm`, never `npm` or `yarn`.

- `pnpm lint` / `pnpm lint:fix`: generated-token and sitemap check + translation check + component-spec check + Prettier + ESLint + Stylelint (check / auto-fix)
- `pnpm tokens`: regenerate `src/styles/tokens.css` from the `tokens.json` snapshot
- `pnpm sitemap`: regenerate `public/sitemap.xml` from the Tool registry (run it after adding a Tool; `pnpm lint` checks it)
- `pnpm i18n:check`: fails when a translation key used in `src/app` is missing from any language file (Transloco keys manager), or a language file is missing. Part of `pnpm lint`; run it on its own while adding user-facing text.
- `pnpm typecheck`: type-check app and spec sources
- `pnpm specs:check`: fails when a component, directive or pipe in `src/app/shared/ui/` or `src/app/layout/` has no co-located `*.spec.ts` that imports it and has a `describe(` block. Part of `pnpm lint`.
- `pnpm pr:review-comments <n>`: prints the inline review comments of PR `<n>` (the automatic review posts its findings there; `gh pr view --comments` does not show them).
- `pnpm test:ci`: unit tests (Vitest), single run, then the tooling tests (`pnpm test:tooling`: token generator, translation check, component-spec check and lint rules, `node --test`). Prefer running a single spec file while iterating.
- `pnpm build`: production build
- `pnpm e2e`: end-to-end tests (Playwright, desktop + mobile), including the accessibility audit, plus the offline test. Starts the dev server itself on `E2E_PORT` (default 4200), and builds the app and serves it on `E2E_OFFLINE_PORT` (default `E2E_PORT` + 1000) for the offline test; set `E2E_BASE_URL` to test a deployed URL instead.
- `pnpm mutation`: mutation testing (Stryker) of the pure domain logic in `*.calc.ts`, running its specs with plain Vitest (`vitest.calc.config.mts`). Fails below the `break` threshold in `stryker.config.mjs`; the HTML report in `reports/mutation/` shows every surviving mutant.

## Testing

- **Unit tests** (`src/**/*.spec.ts`, Vitest): domain logic in `*.calc.ts` and component behaviour.
  Page-level tests call `await expectNoAxeViolations(fixture.nativeElement)` (`src/testing/`) for a fast axe check; colour contrast is left to e2e.
  Every `wt-*` component, directive and pipe and every `layout/` component has a co-located `*.spec.ts` (`pnpm specs:check`) that tests it through its public interface (inputs, DOM, keyboard and ARIA) and runs `expectNoAxeViolations`; `shared/ui/segmented-control/segmented-control.spec.ts` shows the pattern.
- **Tooling tests** (`scripts/*.test.mjs`, `node:test`): the token generator, the translation check, the component-spec check, and every lint rule proven against code it must block and code it must allow.
- **Mutation tests** (`pnpm mutation`, Stryker): change `*.calc.ts` in small ways and check that a spec catches each change. A surviving mutant is a behaviour no test pins down: add the missing test, or, when the mutant cannot change behaviour (an equivalent mutant), leave it. CI runs it on PRs that touch `*.calc.ts`.
- **End-to-end tests** (`e2e/`, Playwright): user flows in a real browser. `e2e/accessibility.spec.ts` audits every page in `e2e/routes.ts` against WCAG 2.2 AA with axe, in the light and dark themes, and checks each has exactly one `h1`. Tool pages come from the Tool registry automatically (each must show the Tool's name as its `h1`); add only pages outside the registry there.
  Specs import `test` from `e2e/fixtures.ts`, never from `@playwright/test` (lint blocks the named import): its fixture makes `navigator.platform` match the emulated device, which Playwright leaves as the host's.
  Service workers are blocked, so a cache never hides a failure, except in `e2e/offline.spec.ts` (the `offline` project), which runs against a production build, waits for the service worker to precache the app, goes offline and opens the home page and every Tool in both languages (ADR 0006).
- Test-quality lint rules reject tests that cannot fail (no assertions, `expect(<literal>)`, conditional or skipped tests). Fix the test, never the rule.
- To check UI work visually, use the Playwright MCP tools against the running dev server (`pnpm start`): open the page, take a snapshot or screenshot, and compare with what was asked.

## Architecture

Organised by Tool, mirroring the domain language:

```
src/
├── styles/          # global styles only: styles.css imports fonts, tokens, reset, base
└── app/
    ├── core/        # shared services and providers (settings store, Tool registry, i18n)
    ├── layout/      # shell pieces (header, skip link, footer): eager, not a Tool
    ├── home/        # the home page (lists the Tool registry), not a Tool
    ├── not-found/   # the page for any unknown address, not a Tool
    ├── shared/
    │   ├── ui/      # wt-* components, directives and pipes (the design system)
    │   └── <name>/  # pure domain modules shared by Tools, e.g. measurement/
    └── tools/
        └── <tool-name>/ # e.g. unit-converter, cut-optimizer
            ├── <tool-name>.routes.ts   # lazy-loaded at /<tool-name>
            ├── <tool-name>.page.ts     # routed page component
            ├── *.calc.ts               # pure domain logic: no Angular, no DOM
            └── components/             # small presentational components
```

Test-only helpers shared by specs (never imported by app code) live in `src/testing/`.

- One Tool = one lazy route at `/<tool-name>` (kebab-case, matching the folder). A Tool is declared only in the Tool registry (`core/tool-registry/tools.ts`), with its name and description in the app-wide translation files under `tools.<toolName>`; the router builds Tool routes from it, so never add them to `app.routes.ts`.
- A Tool must NOT import from another Tool, nor from `layout/`. Move shared code to `shared/` (or `core/` for services and providers).
- Domain logic lives in pure functions in `*.calc.ts` so it can be tested without Angular. Components only handle input, state and presentation.
- Promote code to `shared/` only when a second Tool actually needs it. Design system components (`wt-*`) are the exception: they live in `shared/ui/` from day one.

## Workflow

Trunk-based development. Never commit directly to `main`.

1. Branch from an up-to-date `main`: `feat/<short-name>`, `fix/<short-name>` or `chore/<short-name>`.
2. Keep branches small and short-lived: one issue, one PR.
3. Use Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`).
4. Open a PR that links its issue (`Closes #<n>`). Every PR gets a preview deployment.
   Run `git push` as a command of its own, never chained with `&&`, `|` or `;`: the deny rules that block pushes to `main` match the whole command line, so `git push … && gh pr create --base main` is refused. Then run `gh pr create` separately; `main` is the default base.
   Once a branch is on GitHub it is never rebased: bring it up to date with `main` through `/update-branch`, which merges `origin/main` and pushes without force.
5. CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests and build, deploys the build to Cloudflare Pages (a preview per PR, production on `main`) and runs e2e against that deployment. A PR merges only when CI is green; if it fails, read the failing job's log (`gh run view --log-failed`) and fix the cause.
6. PRs are squash-merged; the branch is deleted after merging.

## Definition of Done

A change is done only when all of these hold:

- `pnpm lint`, `pnpm typecheck` and `pnpm test:ci` pass.
- For any UI change, `pnpm e2e` passes (including the accessibility audit).
- New or changed domain logic is covered by tests written test-first, asserting on behaviour through public interfaces, with expected values taken from the spec or worked examples (never recomputed the way the code does).
- When `*.calc.ts` changes, `pnpm mutation` passes, and every new surviving mutant is either killed by a new test or recognised as equivalent.
- All user-facing text is translated: English source plus Spanish, with no missing keys: `pnpm i18n:check` passes (see `docs/adr/0001-runtime-i18n-with-transloco.md`).
- The UI meets the accessibility requirements below.
- Code, comments, docs, commits and PR descriptions are in English.

Claude Code hooks (`.claude/hooks/`) enforce part of this automatically: every edited file is formatted and linted, and you cannot finish a turn while `pnpm lint`, `pnpm typecheck` or `pnpm test:ci` fail. When a hook reports a problem, fix the cause; never weaken a test, a lint rule or a hook to get past it.

## Translations

Runtime i18n with Transloco (`docs/adr/0001-runtime-i18n-with-transloco.md`), set up in `core/i18n/`. English is the source language; every key exists in English and Spanish. Spanish copy uses the `_Spanish_` terms in `GLOSSARY.md`.

- App-wide text lives in `public/i18n/en.json` and `public/i18n/es.json` (nested keys, e.g. `app.name`).
- Each Tool has its own lazy-loaded scope: `public/i18n/<tool-name>/en.json` and `es.json`, registered on the Tool's route in `<tool-name>.routes.ts` with `providers: [provideTranslocoScope('<tool-name>')]`. In templates its keys are prefixed with the camelCased Tool name: `{{ 'cutOptimizer.title' | transloco }}`.
- A Tool's name and description are the exception: they live app-wide under `tools.<toolName>.name` / `.description`, because the Tool registry and the home page need them without loading the Tool's scope. Since registry keys are plain strings, `tools.spec.ts` checks them instead of `pnpm i18n:check`.
- Specs import `translocoTesting()` from `src/testing/` (real translation files, English active); a Tool's spec passes its scope files keyed `'<tool-name>/<lang>'`.
- Translation keys are string literals in templates or code, so `pnpm i18n:check` can find them.

## Styling

Full decisions in `docs/adr/0003-component-styling.md`; lint enforces most of them.

- Two design artifacts, kept in sync (ADR 0003, "Design artifacts"): the design system (tokens, components, patterns and their states) and the screens (pages and how they lay out at each width). A change to a token, component or pattern updates the design system first, then the screens; a change to a page only updates the screens.
- Every component and directive selector uses the `wt` prefix. A single native element is an attribute selector (`button[wt-button]`); composites and form fields are elements (`<wt-number-field>`). Every building block is a `@Component` with scoped styles, never a styling directive.
- Reflect inputs that affect styling on the host under the same name (`host: { '[attr.variant]': 'variant()' }`) and style them with `:host([variant="primary"])`.
- No `::ng-deep`, no `!important`, no BEM, no utility classes. At most one class per selector, kebab-case; prefer element selectors.
- Logical properties only (`inline-size`, `margin-block-start`, `padding-inline`…).
- Colours and typography only through tokens: `color: var(--ink)`, `font: var(--text-body)`. Set type with the `font` shorthand tokens (`--text-*`); there are no size-only tokens, so `font-size` only takes `inherit`. Never edit `src/styles/tokens.css`: it is generated from the `tokens.json` snapshot of the design system (`pnpm tokens`).
- Global rules belong in `src/styles/` wrapped in `:where()`; everything else is styled by its component.
- Fonts are self-hosted (`public/fonts/`); never load anything from another origin.

## TypeScript Best Practices

- Use strict type checking
- Prefer type inference when the type is obvious
- Avoid the `any` type; use `unknown` when type is uncertain

## Angular Best Practices

- Always use standalone components over NgModules
- Must NOT set `standalone: true` inside Angular decorators. It's the default in Angular v20+.
- Do NOT set `changeDetection: ChangeDetectionStrategy.OnPush` explicitly. `OnPush` is the default in Angular v22+.
- Use signals for state management
- Implement lazy loading for Tool routes
- Do NOT use the `@HostBinding` and `@HostListener` decorators. Put host bindings inside the `host` object of the `@Component` or `@Directive` decorator instead
- Use `NgOptimizedImage` for all static images.
  - `NgOptimizedImage` does not work for inline base64 images.

## Accessibility Requirements

- It MUST pass all AXE checks.
- It MUST follow all WCAG AA minimums, including focus management, color contrast, and ARIA attributes.

## Components

- Keep components small and focused on a single responsibility
- Use `input()` and `output()` functions instead of decorators
- Use `model()` for two-way bound properties with `[(prop)]` syntax instead of pairing `input()` with `output()`
- Use `computed()` for derived state
- Use `linkedSignal()` for state derived from multiple reactive sources that must stay synchronized
- Templates and styles always live in their own files (`button.ts`, `button.html`, `button.css`), never inline. The one exception: test-only host components declared inside a `*.spec.ts`
- Prefer Signal Forms (`@angular/forms/signals`) for new forms. They are stable in Angular v22+ and provide signal-based state, type-safe field access, and schema-based validation
- When not using Signal Forms, prefer Reactive forms instead of Template-driven ones
- Do NOT use `ngClass`, use `class` bindings instead
- Do NOT use `ngStyle`, use `style` bindings instead
- Do NOT import `CommonModule`, import only the directives and pipes the template uses, such as `AsyncPipe` or `DatePipe`
- When using external templates/styles, use paths relative to the component TS file.

## State Management

- Use signals for local component state
- Use `computed()` for derived state
- Keep state transformations pure and predictable
- Do NOT use `mutate` on signals, use `update` or `set` instead
- Stores (services that hold shared state, e.g. `core/settings/settings-store.ts`) expose read-only signals (`asReadonly()`, `computed()`, `toSignal()`) and change state only through methods named for the intent (`setImperialPrecision()`), which enforce the store's rules. Never expose a `WritableSignal`. State owned by another service (e.g. the language, owned by Transloco) is read from it and written through it, never copied into a second signal.

## Templates

- Keep templates simple and avoid complex logic
- Use native control flow (`@if`, `@for`, `@switch`) instead of `*ngIf`, `*ngFor`, `*ngSwitch`
- Use the async pipe to handle observables
- Do not assume globals like (`new Date()`) are available.

## Services

- Design services around a single responsibility
- Use the `providedIn: 'root'` option for singleton services
- Prefer the `@Service` decorator over `@Injectable({providedIn: 'root'})` for new singleton services (Angular v22+)
- Use the `inject()` function instead of constructor injection

## Agent skills

If you are asked to use a skill, command or subagent you cannot find or load, stop and say so. Do not carry on with your own version of it.

### Review before a PR

Run these before opening a PR, in parallel when both apply, and address their findings:

- `test-reviewer` subagent: the PR adds or changes tests.
- `a11y-auditor` subagent: the PR changes UI (needs `pnpm start` running).
- `mattpocock-skills:code-review` skill: every PR (standards + spec fidelity).

### Guardrails

When you add, change or remove a rule, hook, check or agent, record it in `docs/agents/guardrail-log.md`.

### Issue tracker

Issues are tracked in GitHub Issues (legomolina/virutas) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default canonical labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

Adding `ready-for-agent` starts `@claude` on the issue on GitHub once nothing blocks it, and marks it `in-progress`; to work on an issue locally, assign it first (`/create-worktree` does). Every issue that gets `ready-for-agent` also gets exactly one model label, `model:sonnet` or `model:opus`, chosen by the table in `docs/agents/triage-labels.md`. When proposing tickets (e.g. in `to-tickets`), show each one's model so the owner can change it before publishing.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Roadmap

`docs/roadmap.md` lists what to build next, in order. When asked what to work on, start there; an item becomes a GitHub issue when it is picked up.
