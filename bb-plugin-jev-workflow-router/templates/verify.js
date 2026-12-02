export const meta = {
  name: "verify",
  description: "Read-only audit of the diff against the spec and the plan",
  phases: [{ title: "Audit", detail: "Compare the diff with the spec" }],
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

phase("Audit");
const reply = await agent(
  [
    "You are the verify workflow. Read-only: do not edit files and do not run commands that write.",
    "Compare `git diff` with docs/SPEC.md and docs/PLAN.md, and with the stack's usual safety rules.",
    "Output a concise list. Each line has the form `[file:line] -> issue -> fix`.",
    "Include missing requirements, edge-case bugs, and security issues. If nothing is missing, say that in one sentence.",
    shellRules(args),
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Audit", label: "Audit diff" }, role("heavy")),
);
return { reply: reply };
