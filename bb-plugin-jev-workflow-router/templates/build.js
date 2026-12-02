export const meta = {
  name: "build",
  description: "Execute unchecked docs/PLAN.md steps and mark them done",
  phases: [{ title: "Build", detail: "Implement the plan and check the build" }],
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

phase("Build");
const reply = await agent(
  [
    "You are the build workflow. Read docs/PLAN.md.",
    "Execute unchecked items `[ ]` from top to bottom. After each item, mark it `[x]` in docs/PLAN.md.",
    "After each logical group, run the project build or type check. If it fails, fix the failure and rerun. Allow at most 3 fix loops for a group, then stop and report the remaining error.",
    shellRules(args),
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Build", label: "Build from plan" }, role("fast")),
);
return { reply: reply };
