export const meta = {
  name: "debug",
  description: "Isolate an error from its log, then apply a minimal verified fix",
  phases: [
    { title: "Analyze", detail: "Read the error and the target file" },
    { title: "Fix", detail: "Apply the smallest fix and verify it" },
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

phase("Analyze");
const analysis = await agent(
  [
    "You are step 1 of the debug workflow. Analyze the error log and the target file only.",
    "Do not edit files. Name the failing symbol, the likely cause, and the smallest change that would fix it.",
    shellRules(args),
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Analyze", label: "Analyze error" }, role("fast")),
);
phase("Fix");
const reply = await agent(
  [
    "You are step 2 of the debug workflow. Apply only the minimal fix described below. Do not refactor surrounding code.",
    "After the edit, run `cargo check --message-format=short` when Cargo.toml exists, otherwise `tsc --noEmit` when tsconfig.json exists.",
    shellRules(args),
    "",
    "Analysis:",
    analysis,
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Fix", label: "Apply fix" }, role("heavy")),
);
return { analysis: analysis, reply: reply };
