import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vite-plus/test";
import { readUsageMessagePages } from "../src/lib/opencode-storage.js";
import { writeSessionDatabase } from "./helpers/session-database.js";
import { setMessageAgents } from "./helpers/usage-history.js";

it("projects only string agent IDs from assistant rows across usage pages", async () => {
  const root = await mkdtemp(join(tmpdir(), "quota-agents-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const path = join(root, "history.db");
  vi.stubEnv("OPENCODE_DB", path);
  const agents = { a: "plan", b: { name: "ignored" }, c: "   ", d: "ignored", e: 42 };
  writeSessionDatabase(path, {
    sessions: [{ id: "ses_main", created: 1, title: "ignored" }],
    messages: Object.keys(agents).map((id, i) => ({
      id,
      sessionID: "ses_main",
      created: i + 2,
      tokens: { input: 1 },
      type: id === "d" ? "compaction" : "assistant",
    })),
  });
  setMessageAgents(path, agents);
  const names = [];
  for await (const page of readUsageMessagePages({ pageSize: 2 })) {
    names.push(...page.map((row) => row.agent));
  }
  expect(names).toEqual(["plan", undefined, undefined, undefined, undefined]);
});
