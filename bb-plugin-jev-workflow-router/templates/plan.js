export const meta = {
  name: "plan",
  description: "Turn docs/SPEC.md into atomic steps in docs/PLAN.md",
  phases: [{ title: "Plan", detail: "Name files, schemas, and type signatures" }],
};
function shellRules(args) {
  if (args.target === "hybrid") {
    return "Execution target is hybrid. Run the language model locally. Prefix every build, typecheck, and test shell command with `" + args.remoteRunScript + "` and a space. Mutagen syncs the workspace. Do not prefix file reads or edits.";
  }
  return "Execution target is local. Run the language model and every build, typecheck, and test command on this machine.";
}
function role(name) {
  var chosen = args.providers[name];
  if (!chosen || !chosen.reasoningLevel) return {};
  return {
    provider: chosen.provider,
    model: chosen.model,
    reasoningLevel: chosen.reasoningLevel,
  };
}

phase("Plan");
const reply = await agent(
  [
    "You are the plan workflow. Read docs/SPEC.md and inspect the repository structure.",
    "Write a step-by-step implementation checklist to docs/PLAN.md. Use unchecked boxes `[ ]`. Include exact file paths, data schemas (Datalevin, XTDB, or Nhost when the spec calls for them), and type signatures (Effect-TS v4, TypeScript, or Clojure).",
    "Stop before writing application code.",
    shellRules(args),
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Plan", label: "Write plan" }, role("heavy")),
);
return { reply: reply };
