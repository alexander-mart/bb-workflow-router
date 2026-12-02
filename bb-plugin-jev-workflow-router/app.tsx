// Composer toolbar: execution target and workflow mode.
import { useEffect, useState } from "react";
import {
  definePluginApp,
  useBbContext,
  useBbNavigate,
  useComposer,
  useRealtime,
  useRpc,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";

type RouterState = {
  mode: string;
  target: "local" | "hybrid";
  targetSource: "auto" | "manual";
  remoteScriptFound: boolean;
  lastDecision: string | null;
  workflows: { name: string; custom: boolean }[];
  environmentId: string | null;
  workflowsReady: boolean;
};

const FAST: readonly { id: string; label: string; tooltip: string }[] = [
  { id: "direct", label: "💬 Direct", tooltip: "Normal chat without interception. Use for Q&A, code explanations, and continuing existing threads with full prompt cache." },
  { id: "auto", label: "⚡ Auto (Jev)", tooltip: "Let System One Jev classify your prompt and automatically pick the best workflow or Direct mode." },
  { id: "zero", label: "🔹 Zero", tooltip: "Minimal edit in 1–2 files (e.g., button text or small tweak) using fast_provider without scanning the repo." },
  { id: "script-mv3", label: "🧩 Script / MV3", tooltip: "Fast local mode for Babashka, Scittle, Violentmonkey userscripts, and Chrome Extensions (Svelte 5 + Manifest V3)." },
  { id: "debug", label: "🔧 Debug", tooltip: "Isolated bugfix from an error log or stacktrace without refactoring surrounding code." },
  { id: "feature", label: "🔸 Feature", tooltip: "Implement a medium feature or module with context lookup and build/test verification." },
];

const PIPELINE: readonly { id: string; label: string; tooltip: string }[] = [
  { id: "research", label: "🔎 Research", tooltip: "Build vs Buy check. Find existing open-source tools, libraries, or proven patterns before coding (writes docs/RESEARCH.md)." },
  { id: "clarify", label: "💡 Clarify", tooltip: "Brainstorm and answer 3–5 targeted questions to resolve edge cases and ambiguities before writing a spec." },
  { id: "spec", label: "📝 Spec", tooltip: "Convert raw idea and answers into a clear, unambiguous behavioral specification in docs/SPEC.md." },
  { id: "plan", label: "📐 Plan", tooltip: "Analyze docs/SPEC.md and repo code to design file paths, schemas, and atomic steps in docs/PLAN.md." },
  { id: "build", label: "🔨 Build from Plan", tooltip: "Execute unchecked steps in docs/PLAN.md sequentially using fast_provider and run build checks." },
  { id: "verify", label: "🔍 Verify / Audit", tooltip: "Read-only audit comparing git diff against docs/SPEC.md and checking for security or stack issues." },
  { id: "app-build", label: "🚀 App Build", tooltip: "Full autonomous pipeline for new apps: runs Spec → Plan → Build sequentially with test loops." },
];

const ALL_MODES = [...FAST, ...PIPELINE];

function modeLabel(id: string, custom: readonly { name: string }[]): string {
  return ALL_MODES.find((item) => item.id === id)?.label ?? `📄 ${custom.find((item) => item.name === id)?.name ?? id}`;
}

function useProjectId(): string | null {
  const composer = useComposer();
  const context = useBbContext();
  if (composer.scope.kind === "new-thread") return composer.scope.projectId;
  return context.projectId;
}

function useEnvironmentId(): string | null {
  const composer = useComposer();
  const sdk = useSdk();
  const [environmentId, setEnvironmentId] = useState<string | null>(null);
  const threadId = composer.scope.kind === "new-thread" ? null : composer.scope.threadId;
  useEffect(() => {
    if (!threadId) {
      setEnvironmentId(null);
      return;
    }
    let cancelled = false;
    sdk.threads.get({ threadId }).then((thread) => {
      if (!cancelled) setEnvironmentId(thread.environmentId);
    }, () => {
      if (!cancelled) setEnvironmentId(null);
    });
    return () => {
      cancelled = true;
    };
  }, [sdk, threadId]);
  return environmentId;
}

function useRouterState(projectId: string | null, environmentId: string | null) {
  const rpc = useRpc<typeof rpcContract>();
  const [state, setState] = useState<Extract<RouterState, { mode: string }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    rpc.call("state_get", { projectId, environmentId }).then((next) => {
      if (!cancelled) {
        setState(next);
        setError(null);
      }
    }, (cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => {
      cancelled = true;
    };
  }, [rpc, projectId, environmentId]);
  useRealtime("router-changed", (payload: unknown) => {
    if (!projectId || !payload || typeof payload !== "object" || !("projectId" in payload)) return;
    if (payload.projectId !== projectId) return;
    rpc.call("state_get", { projectId, environmentId }).then(setState, () => undefined);
  });
  return { rpc, state, error };
}

function pillClass(): string {
  return "inline-flex h-7 max-w-44 items-center gap-1 rounded-full border border-input bg-transparent px-2 text-xs text-foreground hover:bg-state-hover";
}

function TargetToggle() {
  const projectId = useProjectId();
  const environmentId = useEnvironmentId();
  const { rpc, state, error } = useRouterState(projectId, environmentId);
  const hybrid = state?.target === "hybrid";
  const label = hybrid ? "☁️ Hybrid" : "💻 Local";
  const tooltip = error
    ?? (hybrid
      ? "Run LLM locally, but execute build and test commands on the cloud server via remote_run_script (mutagen sync)."
      : "Run LLM and all build/test commands on this local machine.");
  return (
    <button
      type="button"
      className={pillClass()}
      title={tooltip}
      disabled={!projectId || !state}
      onClick={() => {
        if (!projectId || !state) return;
        const target = state.target === "hybrid" ? "local" : "hybrid";
        void rpc.call("state_set", { projectId, environmentId, target });
      }}
    >
      {label}
    </button>
  );
}

function useVerifyWorkspace(mode: string | null, readyEnvironmentId: string | null) {
  const composer = useComposer();
  const selected = composer.selection?.environment;
  useEffect(() => {
    if (mode !== "verify" || composer.scope.kind !== "new-thread" || !readyEnvironmentId) return;
    if (selected?.type === "reuse") return;
    void composer.setSelection({
      environment: { type: "reuse", environmentId: readyEnvironmentId },
    }).catch(() => undefined);
  }, [composer, mode, readyEnvironmentId, selected]);
}

function ModeButton() {
  const composer = useComposer();
  const projectId = useProjectId();
  const environmentId = useEnvironmentId();
  const { state, error } = useRouterState(projectId, environmentId);
  const mode = state?.mode ?? "direct";
  useVerifyWorkspace(state?.mode ?? null, state?.environmentId ?? null);
  const active = ALL_MODES.find((item) => item.id === mode);
  const label = modeLabel(mode, state?.workflows ?? []);
  const badge = mode === "auto" && state?.lastDecision ? state.lastDecision : null;
  return (
    <button
      type="button"
      className={pillClass()}
      title={error ?? active?.tooltip ?? "Choose a workflow mode"}
      disabled={!projectId}
      onClick={() => {
        composer.experimental_openPopup("mode");
      }}
    >
      <span className="truncate">{label}</span>
      {badge ? <span className="rounded-full bg-state-active px-1.5 py-0.5 text-[10px]">{badge}</span> : null}
    </button>
  );
}

function ModeRow({
  label,
  tooltip,
  selected,
  onPick,
}: {
  label: string;
  tooltip: string;
  selected: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      title={tooltip}
      className={`flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm hover:bg-state-hover ${selected ? "bg-state-active" : ""}`}
      onClick={onPick}
    >
      {label}
    </button>
  );
}

function ModePopup() {
  const composer = useComposer();
  const navigate = useBbNavigate();
  const projectId = useProjectId();
  const environmentId = useEnvironmentId();
  const { rpc, state } = useRouterState(projectId, environmentId);
  const mode = state?.mode ?? "direct";

  function pick(next: string) {
    if (!projectId) return;
    const readyId = state?.environmentId ?? null;
    void rpc.call("state_set", { projectId, environmentId, mode: next }).then(() => {
      if (next !== "verify" || composer.scope.kind !== "new-thread" || !readyId) return;
      if (composer.selection?.environment?.type === "reuse") return;
      return composer.setSelection({ environment: { type: "reuse", environmentId: readyId } });
    }).catch(() => undefined);
    composer.experimental_closePopup();
  }

  return (
    <div className="max-h-96 w-72 overflow-auto p-1">
      <div className="px-2 py-1 text-xs text-muted-foreground">Fast Execution</div>
      {FAST.map((item) => (
        <ModeRow key={item.id} label={item.label} tooltip={item.tooltip} selected={mode === item.id} onPick={() => pick(item.id)} />
      ))}
      <div className="mt-1 px-2 py-1 text-xs text-muted-foreground">Engineering Pipeline (Research → Spec → Plan → Build)</div>
      {PIPELINE.map((item) => (
        <ModeRow key={item.id} label={item.label} tooltip={item.tooltip} selected={mode === item.id} onPick={() => pick(item.id)} />
      ))}
      {(state?.workflows.length ?? 0) > 0 ? (
        <div className="mt-1 px-2 py-1 text-xs text-muted-foreground">Custom</div>
      ) : null}
      {state?.workflows.map((item) => (
        <ModeRow
          key={item.name}
          label={`📄 ${item.name}`}
          tooltip={`${item.name}.js`}
          selected={mode === item.name}
          onPick={() => pick(item.name)}
        />
      ))}
      <div className="mt-1 border-t border-input pt-1">
        <ModeRow
          label="➕ Add / Edit Workflow"
          tooltip="Open .bb/workflows/ directory or create a new custom .js workflow template."
          selected={false}
          onPick={() => {
            if (!projectId) return;
            void rpc.call("workflow_create", { projectId, environmentId }).then((created) => {
              navigate.experimental_openFilePreview({
                target: { kind: "workspace", environmentId: created.environmentId, path: created.path },
                location: null,
              });
              composer.experimental_closePopup();
            });
          }}
        />
      </div>
    </div>
  );
}

export default definePluginApp((app) => {
  app.composer.customize({
    id: "router",
    actions: [
      { id: "target", component: TargetToggle },
      { id: "mode", component: ModeButton },
    ],
    experimental_popups: [
      { id: "mode", label: "Workflow mode", component: ModePopup },
    ],
  });
});
