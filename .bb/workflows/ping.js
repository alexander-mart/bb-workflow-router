export const meta = {
  name: "ping",
  description: "Test workflow that makes no agent calls",
  phases: [{ title: "Ping", detail: "Return immediately" }],
};
phase("Ping");
return { reply: "pong", task: args.task, target: args.target };
