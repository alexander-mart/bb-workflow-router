Route a composer prompt to Direct chat or a workflow, and run builds locally or on a remote host.

## What you get

- A Local / Hybrid toggle. Hybrid prefixes build and test commands with `remote_run_script`.
- A workflow menu: Direct, Auto (Jev), fast edits, and the research → spec → plan → build pipeline.
- Starter workflows in `.bb/workflows/`.

## How it works

Auto (Jev) calls the configured chat completions endpoint and falls back to Direct when the key is missing or the request fails. Other modes start the matching workflow and do not also send the prompt to the selected model.
