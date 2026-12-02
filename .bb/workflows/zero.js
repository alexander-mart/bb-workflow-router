export const meta = {
  name: "zero",
  description: "Minimal edit in one or two files, then a quick type or compile check",
  phases: [{ title: "Edit", detail: "Read the named files and apply a small change" }],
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

phase("Edit");
const reply = await agent(
  [
    "You are the zero workflow. Read only the files the user named. If they named none, change at most two files.",
    "Apply the smallest edit that satisfies the request. Do not scan the repository and do not refactor surrounding code.",
    "Then run one quick check: `cargo check --message-format=short` when Cargo.toml exists, otherwise `tsc --noEmit` when tsconfig.json exists. Skip the check only when neither file exists.",
    shellRules(args),
    "Reply in exactly two sentences: what changed, and the check result.",
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Edit", label: "Zero edit" }, role("fast")),
);
return { reply: reply };
