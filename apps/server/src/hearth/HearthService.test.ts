import { describe, expect, it } from "vite-plus/test";

import { hearthFailure, managedProjectChange, threadOfRef } from "./HearthService.ts";

describe("hearthFailure", () => {
  it("keeps the reason and drops the brief Hearth quotes before it", () => {
    const stderr =
      "hearth: `t3 thread start x # Task\n\nsecret brief\n` failed: No T3 Code project matches 'x'.\n";
    expect(hearthFailure(stderr)).toBe("No T3 Code project matches 'x'.");
  });

  it("keeps a message with no quoted command", () => {
    expect(hearthFailure("hearth: no store\n")).toBe("hearth: no store");
    expect(hearthFailure("  ")).toBe("The hearth command failed.");
  });
});

describe("threadOfRef", () => {
  it("opens only T3 sessions", () => {
    expect(threadOfRef("t3:mcp:abc")).toBe("mcp:abc");
    expect(threadOfRef("codex:abc")).toBeNull();
    expect(threadOfRef(null)).toBeNull();
  });
});

describe("managedProjectChange", () => {
  const db = { path: "/dev/db", name: "db" };
  const web = { path: "/dev/web", name: "web" };

  it("gives a project its own T3 project with its checkouts, even when they are repositories", () => {
    expect(
      managedProjectChange({ existing: null, removedByOwner: false, checkouts: [db, web] }),
    ).toEqual({ type: "create", trackedFolders: [db, web] });
  });

  it("tracks a checkout added to the note later, and leaves a removed project removed", () => {
    expect(
      managedProjectChange({
        existing: { trackedFolders: [db] },
        removedByOwner: true,
        checkouts: [db, web],
      }),
    ).toEqual({ type: "track", trackFolders: [web] });
    expect(
      managedProjectChange({
        existing: { trackedFolders: [db] },
        removedByOwner: true,
        checkouts: [db],
      }),
    ).toEqual({ type: "none" });
    expect(managedProjectChange({ existing: null, removedByOwner: true, checkouts: [db] })).toEqual(
      {
        type: "none",
      },
    );
  });
});
