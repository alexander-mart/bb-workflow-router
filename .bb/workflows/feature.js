export const meta = {
  name: "feature",
  description: "Implement a medium feature after a short context lookup, then run tests",
  phases: [
    { title: "Locate", detail: "Find the files and summarize the context" },
    { title: "Implement", detail: "Write the feature and run tests" },
  ],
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

phase("Locate");
const context = await agent(
  [
    "You are step 1 of the feature workflow. Locate the files this feature should change and summarize the existing types, data flow, and tests.",
    "Do not edit files yet.",
    shellRules(args),
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Locate", label: "Locate context" }, role("fast")),
);
phase("Implement");
const reply = await agent(
  [
    "You are step 2 of the feature workflow. Implement the feature using the context below. Keep the change inside the files that were named.",
    "Run the project's tests for the area you touched. If there is no test runner, run the type or compile check (`cargo test` or `cargo check --message-format=short`, otherwise `tsc --noEmit`).",
    shellRules(args),
    "",
    "Context:",
    context,
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Implement", label: "Implement feature" }, role("heavy")),
);
return { context: context, reply: reply };
