export const meta = {
  name: "app-build",
  description: "Run spec, plan, and build in order for a greenfield app",
  phases: [
    { title: "Spec", detail: "Write docs/SPEC.md" },
    { title: "Plan", detail: "Write docs/PLAN.md" },
    { title: "Build", detail: "Execute the plan" },
  ],
};
phase("Spec");
const spec = await workflow("spec", args);
phase("Plan");
const plan = await workflow("plan", args);
phase("Build");
const build = await workflow("build", args);
return { spec: spec, plan: plan, build: build };
