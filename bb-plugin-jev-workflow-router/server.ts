// jev-workflow-router — composer target and workflow mode, applied at dispatch.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineRpcContract, type BbPluginApi, type Environment } from "@get-bb/plugin-sdk";
import { z } from "zod";

const BUILTIN_MODES = [
  "zero",
  "script-mv3",
  "debug",
  "feature",
  "research",
  "clarify",
  "spec",
  "plan",
  "build",
  "verify",
  "app-build",
] as const;

const JEV_MODES = ["direct", ...BUILTIN_MODES] as const;
const ROUTER_MODES = ["direct", "auto", ...BUILTIN_MODES] as const;

const workflowNameSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u).max(64);
const targetSchema = z.enum(["local", "hybrid"]);

const storedSchema = z.object({
  mode: z.string(),
  target: targetSchema.nullable(),
  lastDecision: z.string().nullable(),
});
type StoredState = z.infer<typeof storedSchema>;

const workflowInfoSchema = z.object({
  name: workflowNameSchema,
  custom: z.boolean(),
});

export const rpcContract = defineRpcContract({
  state_get: {
    input: z.object({
      projectId: z.string().min(1),
      environmentId: z.string().min(1).nullable(),
    }),
    output: z.object({
      mode: z.string(),
      target: targetSchema,
      targetSource: z.enum(["auto", "manual"]),
      remoteScriptFound: z.boolean(),
      lastDecision: z.string().nullable(),
      workflows: z.array(workflowInfoSchema),
      environmentId: z.string().nullable(),
      workflowsReady: z.boolean(),
    }),
  },
  state_set: {
    input: z.object({
      projectId: z.string().min(1),
      environmentId: z.string().min(1).nullable(),
      mode: z.string().optional(),
      target: targetSchema.nullable().optional(),
    }),
    output: z.object({ mode: z.string(), target: targetSchema }),
  },
  workflow_create: {
    input: z.object({
      projectId: z.string().min(1),
      environmentId: z.string().min(1).nullable(),
    }),
    output: z.object({
      name: workflowNameSchema,
      path: z.string(),
      environmentId: z.string(),
    }),
  },
});

const CHANGED = "router-changed";
const PROVIDER_ALIASES: Record<string, readonly string[]> = {
  pi: ["pi"],
  cursor: ["cursor", "acp-cursor"],
  gemini: ["gemini", "acp-gemini"],
};

type AgentSelection = { provider: string; model: string; reasoningLevel: string | null };
type ReasoningModel = {
  defaultReasoningEffort: string;
  reasoningDiscovery?: "known" | "unknown";
  supportedReasoningEfforts: readonly { reasoningEffort: string }[];
};

const LEGACY_ROLE = [
  "function role(name) {",
  "  var chosen = args.providers[name];",
  "  return {",
  "    provider: chosen.provider,",
  "    model: chosen.model,",
  "    reasoningLevel: chosen.reasoningLevel,",
  "  };",
  "}",
].join("\n");
type Decision = { kind: "direct" } | { kind: "workflow"; name: string };

const templateDir = join(dirname(fileURLToPath(import.meta.url)), "templates");

function stateKey(projectId: string): string {
  return `state:${projectId}`;
}

function digest(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

function explicitReasoning(model: ReasoningModel): string | null {
  const supported = model.supportedReasoningEfforts.map((item) => item.reasoningEffort);
  if (supported.includes(model.defaultReasoningEffort)) return model.defaultReasoningEffort;
  const first = supported[0];
  if (first) return first;
  if (model.reasoningDiscovery === "known" && model.defaultReasoningEffort.length > 0) {
    return model.defaultReasoningEffort;
  }
  return null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function queuedText(content: readonly { type: string; text?: string }[]): string {
  return content.flatMap((block) => (block.type === "text" && block.text ? [block.text] : [])).join("").trim();
}

function templateSource(name: string): string | null {
  const path = join(templateDir, `${name}.js`);
  if (!existsSync(path)) return null;
  return readFileSync(path, "utf8");
}

function homeWorkflowNames(): string[] {
  const dir = join(homedir(), ".bb", "workflows");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".js"))
    .map((file) => file.slice(0, -3))
    .filter((name) => workflowNameSchema.safeParse(name).success);
}

function customTemplate(name: string): string {
  return [
    "export const meta = {",
    `  name: "${name}",`,
    '  description: "Custom workflow",',
    '  phases: [{ title: "Run", detail: "Run the requested task" }],',
    "};",
    "function shellRules(args) {",
    '  if (args.target === "hybrid") {',
    '    return "Execution target is hybrid. Prefix every build, typecheck, and test shell command with `" + args.remoteRunScript + "` and a space.";',
    "  }",
    '  return "Execution target is local. Run build and test commands on this machine.";',
    "}",
    "function role(name) {",
    "  var chosen = args.providers[name];",
    "  if (!chosen || !chosen.reasoningLevel) return {};",
    "  return { provider: chosen.provider, model: chosen.model, reasoningLevel: chosen.reasoningLevel };",
    "}",
    'phase("Run");',
    "const reply = await agent(",
    '  ["Custom workflow.", shellRules(args), "", "Task:", args.task].join("\\n"),',
    `  Object.assign({ phase: "Run", label: "${name}" }, role("fast")),`,
    ");",
    "return { reply: reply };",
    "",
  ].join("\n");
}

function execBb(args: string[], cwd: string, extra: NodeJS.ProcessEnv): Promise<string> {
  const bin = process.env.BB_CLI && process.env.BB_CLI.length > 0 ? process.env.BB_CLI : "bb";
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { cwd, env: { ...process.env, ...extra }, timeout: 20_000, maxBuffer: 1_000_000 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error((stderr || stdout || error.message).trim()));
          return;
        }
        resolve(stdout);
      },
    );
  });
}

function readRunId(stdout: string): string {
  const start = stdout.indexOf("{");
  if (start < 0) throw new Error(stdout.trim() || "Workflow run returned no JSON");
  const parsed: unknown = JSON.parse(stdout.slice(start));
  if (typeof parsed !== "object" || parsed === null || !("runId" in parsed)) {
    throw new Error("Workflow run returned no runId");
  }
  const runId = parsed.runId;
  if (typeof runId !== "string" || runId.length === 0) throw new Error("Workflow run returned no runId");
  return runId;
}

export default async function plugin(bb: BbPluginApi) {
  const settings = bb.settings.define({
    jev_api_url: {
      type: "string",
      label: "Jev API URL",
      description: "Chat completions endpoint used by Auto (Jev).",
      default: "https://openrouter.ai/api/v1/chat/completions",
    },
    jev_api_key: {
      type: "string",
      label: "Jev API key",
      description: "Bearer token. Falls back to OPENROUTER_API_KEY when unset.",
      secret: true,
    },
    jev_model: {
      type: "string",
      label: "Jev model",
      default: "typesafe/jev-latest",
    },
    fast_provider: {
      type: "string",
      label: "Fast provider",
      description: "Small edits and build steps. `cursor` maps to acp-cursor and `gemini` to acp-gemini.",
      default: "pi",
    },
    heavy_provider: {
      type: "string",
      label: "Heavy provider",
      default: "cursor",
    },
    alt_provider: {
      type: "string",
      label: "Alt provider",
      default: "gemini",
    },
    remote_run_script: {
      type: "string",
      label: "Remote run script",
      description: "Prefixed to build and test commands when the target is hybrid.",
      default: "./remote-run.sh",
    },
  });

  const listed = await bb.sdk.plugins.list();
  const workflowsPlugin = listed.plugins.find((item) => item.id === "workflows");
  if (!workflowsPlugin?.enabled) {
    bb.log.error("The workflows plugin is not enabled. Workflow modes cannot start until it is installed and enabled.");
  }

  const decisions = new Map<string, Decision>();
  const classifying = new Set<string>();
  const routed = new Map<string, { mode: string; runId: string }>();
  const starting = new Set<string>();

  function routeKey(threadId: string, prompt: string): string {
    return `${threadId}:${digest(prompt)}`;
  }

  function releasePrompt(threadId: string, prompt: string): void {
    void (async () => {
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const rows = await bb.sdk.threads.queuedMessages.list({ threadId });
        const mine = rows.filter((row) => {
          const held = row.waitingOn?.kind === "plugin" && row.waitingOn.pluginId === bb.pluginId;
          return held && queuedText(row.content) === prompt;
        });
        if (mine.length === 0) {
          await delay(40 * (attempt + 1));
          continue;
        }
        for (const row of mine) {
          await bb.sdk.threads.queuedMessages.delete({ threadId, queuedMessageId: row.id });
        }
        return;
      }
    })().catch((error: unknown) => {
      bb.log.warn(`Could not release the routed prompt. ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  async function readStored(projectId: string): Promise<StoredState> {
    const raw = await bb.storage.kv.get<unknown>(stateKey(projectId));
    const parsed = storedSchema.safeParse(raw);
    if (parsed.success) return parsed.data;
    return { mode: "direct", target: null, lastDecision: null };
  }

  async function writeStored(projectId: string, next: StoredState): Promise<void> {
    await bb.storage.kv.set(stateKey(projectId), next);
    bb.realtime.publish(CHANGED, { projectId });
  }

  async function workspace(projectId: string, environmentId: string | null): Promise<Environment | null> {
    if (environmentId) {
      const env = await bb.sdk.environments.get({ environmentId });
      if (env.projectId !== projectId || !env.path) return null;
      return env;
    }
    const found = await bb.sdk.environments.list({ projectId, status: "ready" });
    return found.find((env) => env.path) ?? null;
  }

  async function environmentById(projectId: string, environmentId: string): Promise<Environment | null> {
    try {
      const env = await bb.sdk.environments.get({ environmentId });
      if (env.projectId !== projectId || !env.path) return null;
      return env;
    } catch (error: unknown) {
      bb.log.warn(`Could not read workspace ${environmentId}. ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  async function remoteScriptFound(env: Environment, script: string): Promise<boolean> {
    if (!env.path) return false;
    const path = script.startsWith("/") ? script : join(env.path, script);
    try {
      await bb.sdk.files.read({ hostId: env.hostId, path });
      return true;
    } catch {
      return false;
    }
  }

  async function listWorkflowFiles(env: Environment): Promise<string[]> {
    if (!env.path) return [];
    try {
      const listedFiles = await bb.sdk.files.list({
        hostId: env.hostId,
        path: join(env.path, ".bb", "workflows"),
        includeHidden: true,
      });
      return listedFiles.files
        .map((file) => file.name)
        .filter((name) => name.endsWith(".js"))
        .map((name) => name.slice(0, -3))
        .filter((name) => workflowNameSchema.safeParse(name).success);
    } catch {
      return [];
    }
  }

  async function writeWorkflow(env: Environment, name: string, content: string): Promise<void> {
    if (!env.path) throw new Error("Environment has no workspace path");
    await bb.sdk.files.write({
      hostId: env.hostId,
      path: join(env.path, ".bb", "workflows", `${name}.js`),
      content,
      createParents: true,
    });
  }

  async function ensureBuiltin(env: Environment, name: string): Promise<void> {
    const source = templateSource(name);
    if (!source || !env.path) return;
    const path = join(env.path, ".bb", "workflows", `${name}.js`);
    try {
      const existing = await bb.sdk.files.read({ hostId: env.hostId, path });
      if (existing.content.includes(LEGACY_ROLE)) await writeWorkflow(env, name, source);
    } catch {
      await writeWorkflow(env, name, source);
    }
  }

  async function ensureBuiltins(env: Environment): Promise<void> {
    for (const name of BUILTIN_MODES) await ensureBuiltin(env, name);
  }

  async function resolveTarget(env: Environment | null, stored: StoredState, script: string): Promise<{
    target: "local" | "hybrid";
    source: "auto" | "manual";
    remoteScriptFound: boolean;
  }> {
    const found = env ? await remoteScriptFound(env, script) : false;
    if (stored.target) return { target: stored.target, source: "manual", remoteScriptFound: found };
    return { target: found ? "hybrid" : "local", source: "auto", remoteScriptFound: found };
  }

  async function knownModes(env: Environment | null): Promise<Set<string>> {
    const names = new Set<string>(ROUTER_MODES);
    if (env) {
      for (const name of await listWorkflowFiles(env)) names.add(name);
    }
    for (const name of homeWorkflowNames()) names.add(name);
    return names;
  }

  async function selection(environmentId: string, configured: string): Promise<AgentSelection> {
    const wanted = configured.trim().toLowerCase();
    const aliases = PROVIDER_ALIASES[wanted] ?? [];
    const providers = await bb.sdk.providers.list({ environmentId });
    const match = providers.find((provider) => {
      const id = provider.id.toLowerCase();
      return id === wanted || aliases.includes(provider.id) || provider.displayName.toLowerCase() === wanted;
    });
    if (!match) throw new Error(`Provider is not available in this workspace: ${configured}`);
    const catalog = await bb.sdk.providers.models({ environmentId, providerId: match.id });
    const model = catalog.models.find((item) => item.isDefault) ?? catalog.models[0];
    if (!model) throw new Error(`Provider ${match.id} has no models`);
    const reasoningLevel = explicitReasoning(model);
    if (!reasoningLevel) {
      bb.log.warn(
        `Provider ${match.id}/${model.model || model.id} accepts no explicit reasoning level. Workflow steps for this role inherit the thread's model.`,
      );
    }
    return { provider: match.id, model: model.model || model.id, reasoningLevel };
  }

  async function copyHomeWorkflow(env: Environment, name: string): Promise<void> {
    if (!env.path) return;
    const destination = join(env.path, ".bb", "workflows", `${name}.js`);
    try {
      await bb.sdk.files.read({ hostId: env.hostId, path: destination });
      return;
    } catch {
      // The project copy is missing; fall through to the home template.
    }
    const homePath = join(homedir(), ".bb", "workflows", `${name}.js`);
    if (!existsSync(homePath)) return;
    await writeWorkflow(env, name, readFileSync(homePath, "utf8"));
  }

  async function startWorkflow(input: {
    projectId: string;
    threadId: string;
    environment: Environment;
    name: string;
    task: string;
    target: "local" | "hybrid";
    remoteRunScript: string;
  }): Promise<string> {
    if (!workflowsPlugin?.enabled) {
      throw new Error("The workflows plugin is not enabled");
    }
    if (!input.environment.path) throw new Error("Environment has no workspace path");
    await ensureBuiltin(input.environment, input.name);
    await copyHomeWorkflow(input.environment, input.name);
    const [fast, heavy, alt] = await Promise.all([
      selection(input.environment.id, (await settings.get()).fast_provider),
      selection(input.environment.id, (await settings.get()).heavy_provider),
      selection(input.environment.id, (await settings.get()).alt_provider),
    ]);
    const args = {
      task: input.task,
      target: input.name === "script-mv3" ? "local" : input.target,
      remoteRunScript: input.remoteRunScript,
      providers: { fast, heavy, alt },
    };
    const stdout = await execBb(
      ["workflows", "run", "--name", input.name, "--args", JSON.stringify(args), "--json"],
      input.environment.path,
      {
        BB_THREAD_ID: input.threadId,
        BB_PROJECT_ID: input.projectId,
        BB_ENVIRONMENT_ID: input.environment.id,
      },
    );
    return readRunId(stdout);
  }

  async function classify(text: string): Promise<Decision> {
    const current = await settings.get();
    const apiKey = current.jev_api_key || process.env.OPENROUTER_API_KEY || "";
    if (!apiKey) return { kind: "direct" };
    try {
      const response = await fetch(current.jev_api_url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: current.jev_model,
          temperature: 0,
          messages: [
            {
              role: "system",
              content: `Classify the user task as exactly one of: ${JEV_MODES.join(", ")}. Reply with that token only.`,
            },
            { role: "user", content: text.slice(0, 8000) },
          ],
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) return { kind: "direct" };
      const body: unknown = await response.json();
      const content = readAssistantText(body).trim().toLowerCase().split(/\s+/u)[0]?.replace(/[^a-z0-9-]/gu, "") ?? "";
      if (content === "direct" || content.length === 0) return { kind: "direct" };
      if ((JEV_MODES as readonly string[]).includes(content) && content !== "direct") {
        return { kind: "workflow", name: content };
      }
      return { kind: "direct" };
    } catch (error) {
      bb.log.warn(`Jev classification failed; using Direct. ${error instanceof Error ? error.message : String(error)}`);
      return { kind: "direct" };
    }
  }

  bb.experimental_hooks.on("message.dispatch", async (ctx) => {
    if (ctx.initiator !== "user" || ctx.senderThreadId !== null) return { action: "proceed" };
    if (ctx.originPluginId === "workflows") return { action: "proceed" };
    // Workflow workers are hidden threads. Routing them again rejects the
    // spawn before their workspace is attached ("Failed to create thread").
    if (ctx.thread.visibility === "hidden") return { action: "proceed" };
    const text = ctx.input.text.trim();
    if (!text) return { action: "proceed" };

    const projectId = ctx.project.id;
    const stored = await readStored(projectId);
    const current = await settings.get();
    const resolved = await resolveTarget(ctx.environment, stored, current.remote_run_script);
    let mode = stored.mode;
    if (mode === "auto") {
      const key = `${ctx.thread.id}:${digest(text)}`;
      const cached = decisions.get(key);
      if (!cached) {
        if (!classifying.has(key)) {
          classifying.add(key);
          void classify(text)
            .then(async (decision) => {
              decisions.set(key, decision);
              if (decisions.size > 200) decisions.clear();
              if (decision.kind === "workflow") {
                const latest = await readStored(projectId);
                latest.lastDecision = decision.name;
                await writeStored(projectId, latest);
              }
            })
            .catch((error: unknown) => {
              decisions.set(key, { kind: "direct" });
              bb.log.warn(`Jev classification failed; using Direct. ${error instanceof Error ? error.message : String(error)}`);
            })
            .finally(() => {
              classifying.delete(key);
              void bb.experimental_hooks.recheck("message.dispatch");
            });
        }
        return { action: "wait", reason: "Classifying with Jev" };
      }
      if (cached.kind === "direct") return { action: "proceed" };
      mode = cached.name;
    }
    if (mode === "direct") return { action: "proceed" };
    // This hook runs before a new thread is admitted. A project-default send
    // asks for a worktree that does not exist yet, so ctx.environment is empty
    // and a reject is shown as "Failed to create thread". Verify / Audit binds
    // a ready workspace before that send. If the thread already names one,
    // use it even when the hook context has not filled the path.
    const intentId = ctx.environmentIntent?.kind === "environment" ? ctx.environmentIntent.environmentId : null;
    const boundId = intentId ?? ctx.thread.environmentId;
    const environment = ctx.environment?.path
      ? ctx.environment
      : boundId
        ? await environmentById(projectId, boundId)
        : null;
    if (!environment?.path) {
      if (boundId) {
        return { action: "wait", reason: "Waiting for the workspace before the workflow can start." };
      }
      return { action: "reject", message: "This thread has no workspace, so the workflow cannot start." };
    }
    const key = routeKey(ctx.thread.id, text);
    const prior = routed.get(key);
    if (prior && ctx.queuedMessages.length > 0) {
      releasePrompt(ctx.thread.id, text);
      return {
        action: "wait",
        reason: `Started ${prior.mode} (${prior.runId}). This prompt stays with that workflow.`,
      };
    }
    if (starting.has(key)) return { action: "wait", reason: `Starting ${mode}` };
    starting.add(key);
    try {
      const runId = await startWorkflow({
        projectId,
        threadId: ctx.thread.id,
        environment,
        name: mode,
        task: text,
        target: resolved.target,
        remoteRunScript: current.remote_run_script,
      });
      if (routed.size > 200) routed.clear();
      routed.set(key, { mode, runId });
      releasePrompt(ctx.thread.id, text);
      return {
        action: "wait",
        reason: `Started ${mode} (${runId}). This prompt stays with that workflow.`,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { action: "reject", message: `Could not start ${mode}: ${message}` };
    } finally {
      starting.delete(key);
    }
  });

  bb.rpc.register(rpcContract, {
    async state_get({ projectId, environmentId }) {
      const stored = await readStored(projectId);
      const env = await workspace(projectId, environmentId);
      const current = await settings.get();
      if (env) await ensureBuiltins(env);
      const resolved = await resolveTarget(env, stored, current.remote_run_script);
      const present = new Set<string>(env ? await listWorkflowFiles(env) : []);
      for (const name of homeWorkflowNames()) present.add(name);
      const builtins = new Set<string>(BUILTIN_MODES);
      const workflows = [...present]
        .filter((name) => !builtins.has(name))
        .sort()
        .map((name) => ({ name, custom: true }));
      return {
        mode: stored.mode,
        target: resolved.target,
        targetSource: resolved.source,
        remoteScriptFound: resolved.remoteScriptFound,
        lastDecision: stored.lastDecision,
        workflows,
        environmentId: env?.id ?? null,
        workflowsReady: workflowsPlugin?.enabled === true,
      };
    },
    async state_set({ projectId, environmentId, mode, target }) {
      const stored = await readStored(projectId);
      if (mode !== undefined) {
        const env = await workspace(projectId, environmentId);
        const allowed = await knownModes(env);
        if (!allowed.has(mode)) throw new Error(`Unknown workflow mode: ${mode}`);
        stored.mode = mode;
      }
      if (target !== undefined) stored.target = target;
      await writeStored(projectId, stored);
      const current = await settings.get();
      const env = await workspace(projectId, environmentId);
      const resolved = await resolveTarget(env, stored, current.remote_run_script);
      return { mode: stored.mode, target: resolved.target };
    },
    async workflow_create({ projectId, environmentId }) {
      const env = await workspace(projectId, environmentId);
      if (!env?.path) throw new Error("No workspace is ready for this project");
      await ensureBuiltins(env);
      const existing = new Set(await listWorkflowFiles(env));
      let name = "custom-workflow";
      let suffix = 2;
      while (existing.has(name) || (BUILTIN_MODES as readonly string[]).includes(name)) {
        name = `custom-workflow-${suffix}`;
        suffix += 1;
      }
      await writeWorkflow(env, name, customTemplate(name));
      const stored = await readStored(projectId);
      stored.mode = name;
      await writeStored(projectId, stored);
      return {
        name,
        path: join(env.path, ".bb", "workflows", `${name}.js`),
        environmentId: env.id,
      };
    },
  });
}

function readAssistantText(body: unknown): string {
  if (typeof body !== "object" || body === null || !("choices" in body)) return "";
  const choices = body.choices;
  if (!Array.isArray(choices) || choices.length === 0) return "";
  const first: unknown = choices[0];
  if (typeof first !== "object" || first === null || !("message" in first)) return "";
  const message = first.message;
  if (typeof message !== "object" || message === null || !("content" in message)) return "";
  return typeof message.content === "string" ? message.content : "";
}
