# ContextPilot

**Understand the work. Connect the context. Move forward with confidence.**

ContextPilot is an Atlassian Forge organizational-intelligence app for software teams. It connects Jira issues, Confluence knowledge, decisions, goals, people, teams and Teamwork Graph dependencies so teams can explain why work is blocked, surface delivery risk and decide what to do next — with evidence attached to every claim.

> **Demo workspace:** the UI opens in a clearly labelled fictional workspace (Northstar Labs). Demo mode makes no live Atlassian request and never substitutes sample records for a failed live request.

## What is included

| Area | Behaviour |
| --- | --- |
| Overview | Metrics derived from records, portfolio health, an interactive "why is this blocked?" evidence chain, priority risks, decisions, recommended actions and activity. |
| Projects | Search, filters, sorting, grid/list views, and a detail page with issues, milestones, goals, ownership, dependencies, knowledge and decisions. |
| Knowledge graph | React Flow canvas with eight derived node types, category filters, scope and hop depth, search, minimap, node spotlighting, source preview and explicit loading/error/empty states. |
| Investigations | Evidence-first reports: executive summary, observed evidence, labelled hypotheses, dependencies, impact, actions and sources. Export or copy as Markdown. |
| Ask ContextPilot | Persistent conversations, scope, suggested questions, cited facts, labelled inference and explicit unavailable answers. |
| Risks | Deterministic `likelihood × impact × 4` score, filters, exposure map, evidence and mitigation. Clearly a heuristic, not a prediction. |
| Rovo Agent | `rovo:agent` module, system prompt, conversation starters and four reusable Forge actions with a confirmation gate. |
| Settings | Demo/live isolation, integration health, real diagnostics, declared scopes, data sources, preferences and display/accessibility settings. |

Onboarding: a first-run welcome with role lens (leader, delivery, engineer, explorer), a 60-second spotlight tour, keyboard shortcuts (`⌘K`, `G` + `O/P/K/R`), and text size, contrast and motion preferences.

## Architecture

```
manifest.yml                      Forge modules, functions, actions, scopes, CSP
prompts/contextpilot-agent.md     Rovo agent system prompt (manifest resource)
src/
  App.tsx                         Shell, routing, error boundary, keyboard shortcuts
  store/AppStore.tsx              Workspace state, routes, demo/live isolation
  store/UiStore.tsx               Display, accessibility, role lens, tour state
  components/                     UI primitives, shell, search, source preview, guidance, evidence chain
  pages/                          Overview, Projects, ProjectDetail, KnowledgeGraph, Investigations, Ask, Risks, Rovo, Settings
  data/demo.ts                    Isolated demo dataset
  data/rovo.ts                    Agent and action contract shown in the UI
  lib/                            Selectors, risk model, graph builder, answer engine, investigation builder, platform boundary
  backend/index.ts                Forge resolver definitions + integration health
  backend/actions.ts              Rovo GET/UPDATE action handlers
  backend/intelligence.ts         Live evidence-only report builder
  backend/lib/                    Validation, normalizers, typed errors
  backend/services/               Jira, Confluence, Teamwork Graph, Forge storage adapters
tests/                            Business-logic and adapter tests (24 tests)
```

Presentation, state, intelligence and integration are separated. Privileged calls run only in Forge backend functions; the browser holds no credentials.

## Local development

```bash
npm install
npm run dev        # local preview
npm run build      # production bundle in dist/
npx tsc --noEmit   # full TypeScript check
npx vitest run     # automated tests
```

The browser preview uses `localStorage` as an explicit persistence fallback for preferences and demo artifacts. After deployment, preference persistence routes through the `savePreference` resolver into Forge storage.

## Forge deployment

```bash
npm install -g @forge/cli
forge login
forge create                      # copy the generated app id into manifest.yml
npm install && npm run build
forge lint
forge deploy -e development
forge install -e development --site <your-site>.atlassian.net --product jira
forge install -e development --site <your-site>.atlassian.net --product confluence
forge logs -e development
```

Replace the placeholder `app.id` in `manifest.yml` before deploying. No `.env` file or provider API key is required. Never place Atlassian credentials in `VITE_` variables — they are exposed to the browser.

### Manual configuration and administrator approval

1. **Scopes** — approved by a site administrator during install. `write:jira-work` is used only by the confirmed comment action.
2. **Teamwork Graph** — a Preview API. The app must be allow-listed for the site and these persisted query keys registered: `contextpilot_entity_context`, `contextpilot_work_item_goals`, `contextpilot_work_item_dev_artifacts`, `contextpilot_teams_by_space`. Until then the graph adapter reports an explicit unavailable state.
3. **Rovo** — Rovo must be enabled, the Forge agent published and made available to users. Atlassian safety screening applies.
4. **Confluence compatibility** — install the app on Confluence as well as Jira. Page retrieval respects the user's space permissions.
5. **CSP** — the single-file Vite build requires `unsafe-inline` for scripts and styles in `manifest.yml`. For Marketplace distribution, switch to a multi-asset build and remove these allowances.

### Declared scopes

`read:jira-work`, `write:jira-work`, `read:jira-user`, `read:confluence-content.all`, `read:confluence-space.summary`, `read:page:confluence`, `read:space:confluence`, `read:graph:issue:jira`, `read:graph:issue-comment:jira`, `read:graph:issue-status:jira`, `read:graph:page:confluence`, `read:graph:space:confluence`, `read:graph:user:atlassian`, `read:graph:team:atlassian`, `read:graph:goal:atlassian`, `storage:app`.

## Integration boundary

- **Jira** — `api.asUser().requestJira` for issues and project search; JQL is built server-side from a validated project key. `POST /issue/{key}/comment` is the only write and returns the real HTTP status.
- **Confluence** — `api.asUser().requestConfluence` for page retrieval and a permission-scoped CQL search built from sanitized input.
- **Teamwork Graph** — `api.asUser().requestTeamworkGraph` with a persisted `customQuery` wrapper. Only allow-listed relationship keys are accepted; page size is capped at 25 and traversal at four pages; GraphQL `errors` are surfaced, never read as "no data".
- **Forge storage** — `@forge/kvs` with account-scoped keys for preferences and derived investigations.

## Rovo agent

Module key `contextpilot-intelligence` (display names are limited to 30 characters). Actions:

| Action | Verb | Purpose |
| --- | --- | --- |
| `investigate-project` | GET | Jira + Confluence investigation with evidence and warnings |
| `get-issue-context` | GET | Current-user issue context and relevant knowledge |
| `lookup-graph-relationship` | GET | Allow-listed Teamwork Graph traversal |
| `propose-jira-update` | UPDATE | Jira comment; stages the change without `confirmed=true` and reports the real result |

Guardrails: cite sources for facts, label hypotheses, never invent a root cause, never claim success without a tool result, respect Atlassian permissions, confirm before writes, never expose secrets, and never present demo data as live.

## Scoring

- **Risk:** `likelihood (1–5) × impact (1–5) × 4` → critical ≥ 64, high 40–63, medium 20–39, low < 20. A prioritisation heuristic, not a statistically validated prediction.
- **Investigation confidence:** a transparent evidence-coverage formula, stated in each report. It is not the probability that a hypothesis is true.

## Known limitations

- No live Atlassian workspace is bundled; live features require installation, scopes and graph allow-listing.
- The browser preview does not execute Forge functions; integration states are reported honestly.
- Ask ContextPilot is deterministic in demo mode and calls no external model. Any future LLM step must keep the same evidence contract.
- Only issue comments are supported for writes; arbitrary field updates are rejected until an allow-list exists.

## Security posture

Inputs are validated and allow-listed; no raw JQL, CQL, Cypher or GraphQL is accepted from the client. Retrieval runs as the current user. Storage keys are account-scoped. Consequential writes require an explicit confirmation flag plus a human-readable summary.
