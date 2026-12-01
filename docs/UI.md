### UI Labels, Icons, and Hover Tooltips Specification

Implement exact labels, icons, and hover tooltips (`title` attribute or native UI tooltip component) for both toolbar controls.

#### Control A: Execution Target Toggle (Compact Pill Button)
Display current state icon + short label. Show detailed description on hover:
- `💻 Local`
  - Hover tooltip: "Run LLM and all build/test commands on this local machine."
- `☁️ Hybrid`
  - Hover tooltip: "Run LLM locally, but execute build and test commands on the cloud server via remote_run_script (mutagen sync)."

#### Control B: Workflow Mode Selector (Dropdown Menu with Hover Tooltips)
Display the active mode icon + short label on the button (e.g., `💬 Direct` or `⚡ Auto (Jev)`). Inside the dropdown menu, render two grouped sections with hover tooltips on every item:

**Section 1: Fast Execution**
1. `💬 Direct`
   - Hover tooltip: "Normal chat without interception. Use for Q&A, code explanations, and continuing existing threads with full prompt cache."
2. `⚡ Auto (Jev)`
   - Hover tooltip: "Let System One Jev classify your prompt and automatically pick the best workflow or Direct mode."
3. `🔹 Zero`
   - Hover tooltip: "Minimal edit in 1–2 files (e.g., button text or small tweak) using fast_provider without scanning the repo."
4. `🧩 Script / MV3`
   - Hover tooltip: "Fast local mode for Babashka, Scittle, Violentmonkey userscripts, and Chrome Extensions (Svelte 5 + Manifest V3)."
5. `🔧 Debug`
   - Hover tooltip: "Isolated bugfix from an error log or stacktrace without refactoring surrounding code."
6. `🔸 Feature`
   - Hover tooltip: "Implement a medium feature or module with context lookup and build/test verification."

**Section 2: Engineering Pipeline (Research → Spec → Plan → Build)**
7. `🔎 Research`
   - Hover tooltip: "Build vs Buy check. Find existing open-source tools, libraries, or proven patterns before coding (writes docs/RESEARCH.md)."
8. `💡 Clarify`
   - Hover tooltip: "Brainstorm and answer 3–5 targeted questions to resolve edge cases and ambiguities before writing a spec."
9. `📝 Spec`
   - Hover tooltip: "Convert raw idea and answers into a clear, unambiguous behavioral specification in docs/SPEC.md."
10. `📐 Plan`
    - Hover tooltip: "Analyze docs/SPEC.md and repo code to design file paths, schemas, and atomic steps in docs/PLAN.md."
11. `🔨 Build from Plan`
    - Hover tooltip: "Execute unchecked steps in docs/PLAN.md sequentially using fast_provider and run build checks."
12. `🔍 Verify / Audit`
    - Hover tooltip: "Read-only audit comparing git diff against docs/SPEC.md and checking for security or stack issues."
13. `🚀 App Build`
    - Hover tooltip: "Full autonomous pipeline for new apps: runs Spec → Plan → Build sequentially with test loops."

**Footer Action**
14. `➕ Add / Edit Workflow`
    - Hover tooltip: "Open .bb/workflows/ directory or create a new custom .js workflow template."

