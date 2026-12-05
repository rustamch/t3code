import type { HearthAgent, HearthOverview } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  groupHearthOverview,
  hearthThreadId,
  hearthThreadRoles,
  quickLaunchTitle,
} from "./hearthGroups";

const project = (id: string, status = "active") => ({
  id,
  title: id,
  status,
  repos: [],
  paths: [],
  now: null,
  path: `projects/${id}.md`,
  lead: null,
});
const agent = (projectId: string, status: HearthAgent["status"]): HearthAgent => ({
  ref: `t3:${projectId}`,
  link: null,
  project: projectId,
  title: "t",
  purpose: "p",
  status,
  branch: null,
  launched_at: "2026-11-22T00:00:00Z",
  path: `agents/${projectId}.md`,
  role: null,
});

describe("groupHearthOverview", () => {
  it("puts what waits on the owner first and keeps sessions of unlisted projects", () => {
    const overview: HearthOverview = {
      schema: "hearth.overview/1",
      owner: "alex",
      coordinator: null,
      projects: [
        project("idle"),
        project("old", "archived"),
        project("paused", "paused"),
        project("random"),
        project("waiting"),
      ],
      agents: [agent("running", "working"), agent("old", "done")],
      inbox: [
        {
          kind: "action",
          title: "pick",
          detail: null,
          project: "waiting",
          path: "projects/waiting.md",
          link: null,
          ref: null,
          at: null,
        },
      ],
    };
    const groups = groupHearthOverview(overview);
    expect(groups.map((group) => group.id)).toEqual([
      "random",
      "waiting",
      "running",
      "idle",
      "paused",
    ]);
    expect(groups[2]?.project).toBeNull();
    // An archived project shows, last, only when asked for, even though a session names it.
    expect(groupHearthOverview(overview, { showArchived: true }).map((group) => group.id)).toEqual([
      "random",
      "waiting",
      "running",
      "idle",
      "paused",
      "old",
    ]);
  });

  it("titles a quick launch from its first line, within the limit", () => {
    expect(quickLaunchTitle("  rename the file\nand more")).toBe("rename the file");
    expect(quickLaunchTitle("x".repeat(80))).toBe(`${"x".repeat(59)}…`);
  });

  it("reads only T3 session refs", () => {
    expect(hearthThreadId("t3:abc")).toBe("abc");
    expect(hearthThreadId("codex:abc")).toBeNull();
    expect(hearthThreadId(null)).toBeNull();
  });
  it("names each open lead's thread and the sessions of its project", () => {
    const session = (ref: string, projectId: string, status: HearthAgent["status"]) => ({
      ...agent(projectId, status),
      ref,
    });
    const lead = (ref: string, projectId: string, status: HearthAgent["status"]) => ({
      ...session(ref, projectId, status),
      role: "lead",
    });
    const overview: HearthOverview = {
      schema: "hearth.overview/1",
      owner: "alex",
      coordinator: null,
      projects: [],
      agents: [
        lead("t3:lead-a", "a", "working"),
        session("t3:a1", "a", "working"),
        session("t3:a2", "a", "done"),
        lead("t3:lead-b", "b", "blocked"),
        lead("t3:old-lead", "c", "done"),
        session("t3:c1", "c", "working"),
        session("codex:a3", "a", "working"),
      ],
      inbox: [
        {
          kind: "blocked",
          title: "b lead",
          detail: "OK to push",
          project: "b",
          path: "agents/b.md",
          link: null,
          ref: "t3:lead-b",
          at: null,
        },
      ],
    };
    const roles = hearthThreadRoles(overview);
    // Open sessions count toward what the lead runs, one outside T3 too; a closed one still sits under it.
    expect(roles.get("lead-a")).toEqual({ kind: "lead", state: { kind: "running", sessions: 2 } });
    expect(roles.get("a1")).toEqual({ kind: "session" });
    expect(roles.get("a2")).toEqual({ kind: "session" });
    expect(roles.get("lead-b")).toEqual({
      kind: "lead",
      state: { kind: "blocked", reason: "OK to push" },
    });
    // A closed lead leads nothing, and sessions outside T3 have no thread.
    expect(roles.has("old-lead")).toBe(false);
    expect(roles.has("c1")).toBe(false);
    expect(roles.size).toBe(4);
  });
});
