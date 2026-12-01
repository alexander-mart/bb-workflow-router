Create a local plugin for `bb` in the `./bb-plugin-jev-workflow-router` directory. Set the plugin name to `jev-workflow-router`.

### 1. Execution Matrix (Target x Provider x Workflow)
Support two execution targets synchronized via `mutagen`:
- `local`: Run LLM providers and build/test commands locally.
- `hybrid`: Run LLM providers locally (`pi`, `cursor`, `gemini`), and run build/test commands on the cloud server via `remote_run_script` (default `./remote-run.sh`).

Auto-detect the initial target when opening a project: if `remote_run_script` exists in the project root, set target to `hybrid`; otherwise set it to `local`. Allow manual override via a toolbar toggle.

Configure these provider roles in `snake_case` settings:
- `fast_provider`: Default to `pi` (fast local execution).
- `heavy_provider`: Default to `cursor` (complex architecture and planning).
- `alt_provider`: Default to `gemini` (research, clarification, and backup).

### 2. User Interface (Two Toolbar Controls)
Add two compact controls to the composer toolbar next to the model selector and persist their state:

**Control A: Execution Target Toggle**
- `Local`
- `Hybrid`

**Control B: Workflow Mode Selector**
Group the options clearly into two sections:

*Section 1: Fast Execution*
1. `Direct`: Default mode for continued threads. Pass the message directly to the active local provider and model without calling the router.
2. `Auto (Jev)`: Send the prompt text to the TypeSafe Jev model (`typesafe/jev-latest`) before execution. Classify the task into `direct`, `zero`, `script-mv3`, `debug`, `feature`, `research`, `clarify`, `spec`, `plan`, `build`, or `app-build`. Show a short badge with the chosen mode.
3. `Zero`: Run `zero.js` for small edits in 1 or 2 files.
4. `Script / MV3`: Run `script-mv3.js` for Babashka, Scittle, Violentmonkey userscripts, or Chrome Extensions (Svelte 5 + Manifest V3). Force `local` execution target for this mode.
5. `Debug`: Run `debug.js` for isolated error/log fixing.
6. `Feature`: Run `feature.js` for medium features with tests.

*Section 2: Engineering Pipeline (Research -> Spec -> Plan -> Build)*
7. `Research`: Run `research.js` (Build vs Buy / Existing Solutions check -> writes `docs/RESEARCH.md`).
8. `Clarify`: Run `clarify.js` (Brainstorm and ask 3 to 5 targeted questions before writing a spec).
9. `Spec`: Run `spec.js` (Convert raw idea and answers into `docs/SPEC.md`).
10. `Plan`: Run `plan.js` (Analyze `docs/SPEC.md` + repository code -> write atomic steps in `docs/PLAN.md`).
11. `Build from Plan`: Run `build.js` (Execute `docs/PLAN.md` step by step using `fast_provider`).
12. `Verify / Audit`: Run `verify.js` (Read-only audit of code against `docs/SPEC.md` and stack best practices).
13. `App Build`: Run `app-build.js` (Autonomous pipeline: `Spec` -> `Plan` -> `Build` with test loop).
14. `+ Add / Edit Workflow`: Open `.bb/workflows/` (or `~/.bb/workflows/`) or create a new template `.js` workflow file and register it in the selector immediately.

### 3. Routing Logic and Settings (`snake_case`)
Intercept the prompt in the composer submit hook:
- If mode is `Direct`, pass the message to the standard `bb` pipeline without changes.
- If mode is `Auto (Jev)`, send the prompt to the Jev API. If Jev returns `direct`, pass the message without changes. If Jev returns a workflow name, start that workflow. If `jev_api_key` is missing or the network fails, fall back to `Direct`.
- If mode is a specific workflow, start that workflow through the `workflows` API or `bb thread spawn`.

Define all plugin settings using `snake_case`:
- `jev_api_url`: Default to `https://openrouter.ai/api/v1/chat/completions`.
- `jev_api_key`: Read from `OPENROUTER_API_KEY` environment variable or plugin config.
- `jev_model`: Default to `typesafe/jev-latest`.
- `fast_provider`: Default to `pi`.
- `heavy_provider`: Default to `cursor`.
- `alt_provider`: Default to `gemini`.
- `remote_run_script`: Default to `./remote-run.sh`.

### 4. Starter Workflow Templates (`.bb/workflows/`)
Create complete `.js` workflow templates that respect the `Local` / `Hybrid` target flag (prefixing build/test shell commands with `remote_run_script` when target is `hybrid`):

1. `zero.js`: Use `fast_provider`. Read only the target file. Apply minimal edit. Run quick type/compile check (`cargo check --message-format=short` or `tsc --noEmit`). Reply in two sentences.
2. `script-mv3.js`: Use `fast_provider` on `local`. Enforce stack rules: preserve `==UserScript==` headers and `@grant`/`@match` for Violentmonkey; enforce Manifest V3 CSP rules and Svelte 5 runes (`$state`, `$derived`) without legacy `export let` for extensions; use built-in Babashka pods/libraries (`babashka.fs`, `cheshire`, `http-kit`) for `.bb` scripts.
3. `debug.js`: Step 1 (`fast_provider`): analyze error log and target file only. Step 2 (`heavy_provider`): apply minimal fix and run type/compile verification.
4. `feature.js`: Step 1 (`fast_provider`): locate target files and summarize context. Step 2 (`heavy_provider`): implement feature and run tests.
5. `research.js`: Use `alt_provider` (or `heavy_provider`). Do not write application code. Investigate existing open-source tools, libraries, CLI utilities, or proven patterns from other products that solve the user's goal. Evaluate three options: (A) Use existing tool/script as-is, (B) Assemble from existing libraries/APIs (e.g., Babashka, Effect-TS, Datalevin, XTDB, Nhost), (C) Build custom from scratch. Write findings and a clear "Build vs Reuse" recommendation to `docs/RESEARCH.md`.
6. `clarify.js`: Use `alt_provider` (or `heavy_provider`). Do not modify code. Analyze the user's idea (and `docs/RESEARCH.md` if present). Ask 3 to 5 concise, numbered questions with concrete options to resolve edge cases, data storage, and UX ambiguities. Stop and wait for user answers.
7. `spec.js`: Use `heavy_provider`. Read `docs/RESEARCH.md` and `docs/CLARIFY.md` (if present) plus the user prompt. Write a clear, unambiguous behavioral specification in `docs/SPEC.md` (user flows, inputs/outputs, error handling, edge cases) without implementation code.
8. `plan.js`: Use `heavy_provider`. Read `docs/SPEC.md` and inspect the repository structure. Write a detailed, step-by-step implementation checklist in `docs/PLAN.md` with exact file paths, data schemas (`Datalevin`/`XTDB`/`Nhost`), and type signatures (`Effect-TS v4` / TypeScript / Clojure). Stop before writing code.
9. `build.js`: Use `fast_provider`. Read `docs/PLAN.md`. Execute unchecked items `[ ]` sequentially, mark them `[x]` in `docs/PLAN.md`, and run build/type checks after each logical group (maximum 3 fix loops).
10. `verify.js`: Use `heavy_provider` in read-only mode. Compare `git diff` against `docs/SPEC.md` and `docs/PLAN.md`. Output a concise list of missing requirements, edge-case bugs, or security issues (`[file:line] -> issue -> fix`).
11. `app-build.js`: Chain `spec.js` -> `plan.js` -> `build.js` sequentially for greenfield projects.

### 5. Installation and Output
1. Check if the official `workflows` plugin is installed via `bb` CLI.
2. Write complete, functional code without placeholders.
3. Install the plugin with `bb plugin install ./bb-plugin-jev-workflow-router --yes`.
4. Print a short guide on how to set `jev_api_url` and `jev_api_key`, and how to add a custom workflow.
