export const meta = {
  name: "clarify",
  description: "Ask three to five concrete questions and wait, without editing code",
  phases: [{ title: "Clarify", detail: "Resolve edge cases before a spec is written" }],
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

phase("Clarify");
const reply = await agent(
  [
    "You are the clarify workflow. Do not modify code.",
    "Read the user's idea and docs/RESEARCH.md when that file exists.",
    "Ask 3 to 5 concise numbered questions. Each question must offer concrete options and must target an edge case, data storage, or a UX ambiguity.",
    "Stop after the questions. Do not write a spec and do not invent the user's answers.",
    shellRules(args),
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Clarify", label: "Ask questions" }, role("alt")),
);
return { reply: reply };
