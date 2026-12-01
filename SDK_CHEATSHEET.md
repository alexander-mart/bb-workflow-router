# BB Plugin SDK — cheat sheet

Condensed contract for **bb-workflow-router** (BB `0.5.x`, Plugin SDK `0.6.x`). Authoritative detail: `bb guide plugins`, skills `bb-plugin-authoring` and `bb-cli`, and [Plugin Guide](https://getbb.app/plugin-guide).

---

## 1. Manifest (`package.json`)

Manifest is the package manifest. Plugin id = final package name component minus `bb-plugin-` prefix (lowercased, non-alphanumerics → `-`).

```json
{
  "name": "bb-plugin-workflow-router",
  "version": "0.1.0",
  "type": "module",
  "engines": {
    "bb": ">=0.50",
    "bbPluginSdk": ">=0.6.0"
  },
  "bb": {
    "name": "Workflow Router",
    "description": "One-line purpose shown in Settings and marketplace.",
    "branding": { "icon": "Workflow" },
    "server": "./server.ts",
    "app": "./app.tsx",
    "host": "./host.ts",
    "skills": ["skills"]
  }
}
```

| Field | Required | Notes |
|--------|----------|--------|
| `bb.server` | yes | Backend factory: `export default async function plugin(bb: BbPluginApi)` |
| `bb.app` | no | Frontend: `export default definePluginApp((app) => { … })` |
| `bb.host` | no | Full-trust Node ESM on enrolled hosts (provider bridges, host RPC) |
| `bb.skills` | no | Agent skill dirs (`skills/<name>/SKILL.md`); `[]` opts out |
| `bb.name`, `bb.description`, `bb.branding.icon` | yes | Human identity; icon = BB glyph name or `./assets/icon.svg` |
| `bb.themes` | no | Palette CSS + optional code themes |
| `engines.bb` / `engines.bbPluginSdk` | optional | Checked on load/update |

**Build / install**

- Path install: server loads `bb.server` as TS; `bb plugin build` → `dist/server.js`, `dist/app.js`, `dist/app.css`, maps + meta.
- Frontend: React and `@get-bb/plugin-sdk` are **runtime-shimmed** (never bundled).
- `bb plugin new <name>` · `bb plugin install .` · `bb plugin dev` · `bb plugin types` · `bb plugin build`

---

## 2. Backend skeleton

```ts
import type { BbPluginApi } from "@get-bb/plugin-sdk";

export default async function plugin(bb: BbPluginApi) {
  bb.rpc.register(contract, handlers);
  bb.agents.tools.register({ … });
  bb.cli.register(…);
  bb.events.on("message.dispatched", …);
  bb.experimental_hooks.on("message.dispatch", onDispatch);
  bb.onDispose(() => { … });
}
```

Factory runs at load/reload/enable (30s budget). See `backend-foundation.md`, `backend-events.md`, `backend-cli-agents.md`.

---

## 3. Composer toolbar UI (`app.composer.customize`)

Entry: `definePluginApp` from `@get-bb/plugin-sdk/app`.

```ts
export default definePluginApp((app) => {
  app.composer.customize({
    id: "my-plugin-composer",
    scopes: ["thread", "new-thread"], // omit = thread + queued-message + new-thread
    actions: [{ id: "my-btn", component: MyToolbarButton }],
    plusMenu: […],
    sendMenu: […],
    banners: [{ id: "…", component: Banner, chrome?: "card" | "bare" }],
    richText: { effects: [{ id, className, match: (text) => ranges }] },
    experimental_popups: [{ id, label, component }],
  });
});
```

### Toolbar buttons (`actions`)

- React components rendered **in the composer chrome before native voice/submit**.
- Not shown in **compact** layout (pattern: render a fallback in a `banner` with `chrome: "bare"` — see **md-prompt**).
- Inside the component, `useComposer()` binds to **that** composer.
- Typical pattern: `size-7` icon button, `aria-label`, `disabled={composer.isSubmitting}`.

**Installed examples**

| Plugin | Path (cache) | What it adds |
|--------|----------------|--------------|
| **voice-ink** | `~/.bb/plugins/cache/.../xMinor-1/bb-plugins/.../voice-ink/app.tsx` | `actions`: mic + conversation buttons |
| **md-prompt** | `~/.bb/plugins/cache/.../AdzeB/bb-plugin-md-prompt/.../app.tsx` | `actions`: Markdown highlight toggle |

### Host-rendered menus

**`plusMenu`** — rows in the `+` menu (also in sent-message editor for `scope: thread`).

```ts
{
  id: "append-checklist",
  label: "Append checklist",
  icon?: "FileText",
  description?: "…",
  disabled?: boolean | ((composer) => boolean),
  run: ({ composer }) => composer.insert("…", { at: "end", block: true }),
}
```

**`sendMenu`** — menu beside Send (only when submit is allowed); same item shape as `plusMenu`.

**Example:** **file-manager** — `plusMenu` row opens file picker via banner bus (`file-manager/app.tsx`).

### Popups & commands

- `composer.experimental_openPopup(id)` · `composer.experimental_closePopup()`
- `app.composer.experimental_registerCommand({ id, title, defaultShortcut?, run: ({ composer }) => … })`

### `useComposer()` essentials

| Member | Role |
|--------|------|
| `scope` | `thread` \| `queued-message` \| `new-thread` + ids |
| `draft` / `text` | Immutable `{ text, mentions, attachments }` |
| `replace` / `insert` | Edit draft |
| `submit({ experimental_mode?, sendAt?, experimental_data? })` | Same as Enter; `experimental_data` → dispatch hook |
| `setSelection({ projectId?, environment?, providerId?, model?, … })` | Picker overrides |
| `isSubmittingBlocked`, `submittingBlockedReason` | Gate UI like Send |

`experimental_data` on submit is namespaced by plugin id and exposed to hooks as `ctx.experimental_submission` on the **initial** composer attempt only.

---

## 4. Submit / dispatch hook (`message.dispatch`)

Single admission hook — every message (start, steer, queue drain, retry) passes **once per attempt**.

```ts
bb.experimental_hooks.on("message.dispatch", (ctx) => {
  // ctx.thread, ctx.attempt: "start-turn" | "join-turn"
  // ctx.project, ctx.environment, ctx.host, ctx.input { blocks, text }
  // ctx.initiator: "user" | "agent" | "system" | "mixed"
  // ctx.queuedMessages: queued rows in order, else []
  // ctx.experimental_submission: plugin-owned data from composer.submit, else null
  // ctx.origin, ctx.originPluginId, ctx.parentThreadId, …

  if (blocked) return { action: "reject", message: "Shown to user (409 dispatch_rejected)" };
  if (defer) return { action: "wait", reason: "…", sendAt?: number };
  return { action: "proceed" };
});
```

| Decision | Effect |
|----------|--------|
| `{ action: "proceed" }` | Continue scheduling |
| `{ action: "wait", reason, sendAt? }` | Queue row; `waitingOn` = your plugin; user sees card above composer |
| `{ action: "reject", message }` | Block; toast to user |

Release waits: `await bb.experimental_hooks.recheck("message.dispatch")` when your condition changes (not on timeline).

Types: `MessageDispatchHookContext`, `MessageDispatchHookDecision`, `PluginHookName = "message.dispatch"`.

---

## 5. Workflows plugin (builtin reference)

**Install:** `bb plugin enable workflows` · **root:** builtin `workflows` (server bundle under app resources; data under `~/.bb/plugins/workflows/` e.g. `data.db`).

| Surface | Details |
|---------|---------|
| **Manifest** | `bb-plugin-workflows`, `server`/`app` → `dist/*`, `skills/workflows/` |
| **Service** | `workflow-worker` (background) |
| **CLI** | `bb workflows validate|run|status|history|list|stop` (requires project thread context) |
| **Agent tools** | `bb_workflow_run` (returns `runId` + `previewDirective`), `bb_workflow_result` (structured worker output) |
| **Frontend** | `hasApp: true` — UI bundle for runs/settings (no composer toolbar pattern required for orchestration) |

### Workflow source file format

- Plain **JavaScript** (not TS), max **512 KiB**, no imports/fs/shell/network/clock/random in the script body.
- Must start with a **pure literal** `export const meta = { … }` (parsed without execution).

```js
export const meta = {
  name: "review-change",           // required, kebab-case
  description: "…",                // required
  phases: [{ title: "Review", detail?: "…" }],  // optional; titles unique
  inputSchema: { … },              // optional, Ajv-safe subset
  outputSchema: { … },             // optional
};
```

**Runtime API inside script:** `agent()`, `parallel()`, `pipeline()`, `phase()`, `log()`, `workflow()`, `args`, `budget()`.

**Source selection** (`bb_workflow_run` / CLI — exactly one):

| Mode | Field | Resolution |
|------|--------|------------|
| Inline | `script` | JS string (`source` alias) |
| File | `scriptPath` | Relative to workspace or absolute within workspace |
| Named | `name` | `.bb/workflows/<name>.js` in project workspace |

**Agent call:**

```js
await agent("prompt", {
  label?: "…",
  phase?: "Review",
  schema?: { type: "object", … },  // forces bb_workflow_result tool
  provider, model, reasoningLevel,  // all three or inherit origin thread
});
```

**Run lifecycle:** immediate run id → emit `previewDirective` once in chat → `bb workflows status <id>` · paginated `history` → completion steers origin thread (agent-only). Resume: same source + `resumeRunId` (replay longest unchanged prefix).

Full spec: skill `workflows` → `references/authoring.md`, `references/runs.md`, `references/orchestration.md`.

---

## 6. Quick pointers for bb-workflow-router

| Goal | SDK surface |
|------|-------------|
| Toolbar route picker / workflow trigger | `app.composer.customize({ actions, sendMenu })` |
| Block or defer sends by route/rules | `bb.experimental_hooks.on("message.dispatch")` |
| Attach metadata from composer UI | `composer.submit({ experimental_data: { … } })` → read `ctx.experimental_submission` |
| Run multi-agent pipeline | Workflows plugin + `.bb/workflows/*.js` or inline `bb_workflow_run` |
| Provider/model override per send | `composer.setSelection({ providerId, model, … })` before submit |

**Verify before coding:** `bb plugin types`, `bb plugin build`, reference plugins above under `~/.bb/plugins/cache/`.