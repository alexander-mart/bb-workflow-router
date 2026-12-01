# jev-workflow-router

Composer controls that route a prompt to Direct chat or a BB workflow, and choose local or hybrid build execution.

- `server.ts` intercepts `message.dispatch`, classifies Auto (Jev) prompts, and starts `.bb/workflows/<name>.js`.
- `app.tsx` adds the Local/Hybrid toggle and the workflow menu to the composer toolbar.
- `templates/` is copied into a project’s `.bb/workflows/` when those files are missing.
- `skills/jev-workflow-router/SKILL.md` documents the settings and custom workflows.

Settings are `snake_case`: `jev_api_url`, `jev_api_key`, `jev_model`, `fast_provider`, `heavy_provider`, `alt_provider`, `remote_run_script`.
