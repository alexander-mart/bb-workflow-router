export const meta = {
  name: "research",
  description: "Compare reuse and custom build, then write docs/RESEARCH.md",
  phases: [{ title: "Research", detail: "Find existing tools and recommend reuse or build" }],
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

phase("Research");
const reply = await agent(
  [
    "You are the research workflow. Do not write application code and do not change source files other than docs/RESEARCH.md.",
    "Investigate existing open-source tools, libraries, CLI utilities, or proven patterns that solve the user's goal.",
    "Evaluate three options: (A) use an existing tool or script as-is, (B) assemble the solution from existing libraries or APIs such as Babashka, Effect-TS, Datalevin, XTDB, or Nhost, (C) build it custom from scratch.",
    "Write the findings and a clear Build vs Reuse recommendation to docs/RESEARCH.md.",
    shellRules(args),
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Research", label: "Build vs reuse" }, role("alt")),
);
return { reply: reply };
