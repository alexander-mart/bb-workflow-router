---
name: jev-workflow-router
description: Route a composer prompt to Direct chat or a BB workflow, and choose local or hybrid execution. Use when setting jev_api_url, jev_api_key, provider roles, or adding a custom workflow.
---

# Jev workflow router

The composer toolbar has two controls. `Local` / `Hybrid` chooses where build and test commands run. The mode menu chooses Direct chat or a workflow under `.bb/workflows/`.

Settings use snake_case and live on the plugin:

- `jev_api_url` — default `https://openrouter.ai/api/v1/chat/completions`
- `jev_api_key` — secret; when empty, Auto (Jev) uses `OPENROUTER_API_KEY`
- `jev_model` — default `typesafe/jev-latest`
- `fast_provider` — default `pi`
- `heavy_provider` — default `cursor` (resolved to `acp-cursor` when that is the installed id)
- `alt_provider` — default `gemini` (resolved to `acp-gemini` when that is the installed id)
- `remote_run_script` — default `./remote-run.sh`

Set them with `bb plugin config jev-workflow-router set <key> <value>`.

If the project root contains `remote_run_script`, the target starts as Hybrid. The toolbar toggle stores a manual override for that project.

`Direct` sends the prompt through the normal BB pipeline. Any other mode starts `.bb/workflows/<mode>.js` in the same thread and keeps that thread. The prompt is not also sent to the selected model. `Auto (Jev)` classifies first and falls back to Direct when the key is missing or the request fails. `Script / MV3` always uses the local target.

A provider role is passed to the workflow only when that model accepts an explicit reasoning level. Gemini CLI models currently advertise no explicit level, so a role pointed at Gemini inherits the thread's own model.

To add a workflow, choose `Add / Edit Workflow` in the mode menu, or drop a `.js` file in `.bb/workflows/` or `~/.bb/workflows/`. The file must start with `export const meta` and use a lowercase kebab-case name. It appears in the menu on the next refresh. `args.task`, `args.target`, `args.remoteRunScript`, and `args.providers.fast|heavy|alt` (`provider`, `model`, `reasoningLevel`) are passed in.
