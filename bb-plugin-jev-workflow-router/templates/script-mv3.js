export const meta = {
  name: "script-mv3",
  description: "Local fast edits for Babashka, Scittle, Violentmonkey, and Manifest V3 extensions",
  phases: [{ title: "Script", detail: "Edit the script or extension and check it locally" }],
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

phase("Script");
const reply = await agent(
  [
    "You are the script-mv3 workflow. Execution is forced to local. Do not call a remote run script.",
    "Use the fast provider. Obey the stack that matches the files you touch:",
    "- Violentmonkey userscripts: preserve the ==UserScript== header and the existing @grant and @match lines.",
    "- Chrome extensions: Manifest V3 only. Honor the extension CSP. Use Svelte 5 runes ($state, $derived) and do not add legacy `export let` props.",
    "- Babashka (.bb): prefer built-in pods and libraries babashka.fs, cheshire, and http-kit.",
    "- Scittle: keep the page self-contained and do not add a bundler.",
    "Make the requested change, then run the smallest local check that applies (babashka --main, node --check, or the project typecheck). Stay inside one or two files unless the task names more.",
    "",
    "Task:",
    args.task,
  ].join("\n"),
  Object.assign({ phase: "Script", label: "Script edit" }, role("fast")),
);
return { reply: reply };
