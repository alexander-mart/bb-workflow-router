export const meta = {
  name: "spec",
  description: "Turn the idea and prior answers into docs/SPEC.md",
  phases: [{ title: "Spec", detail: "Write the behavioral specification" }],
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

phase("Spec");
const reply = await agent(
  [
    "You are the spec workflow. Read docs/RESEARCH.md and docs/CLARIFY.md when they exist, plus the user prompt.",
    "Write a clear behavioral specification to docs/SPEC.md: user flows, inputs and outputs, error handling, and edge cases.",
    "Do not include implementation code.",
    shellRules(args),
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Spec", label: "Write spec" }, role("heavy")),
);
return { reply: reply };
