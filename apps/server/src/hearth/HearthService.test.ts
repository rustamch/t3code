import { describe, expect, it } from "vite-plus/test";

import { hearthFailure } from "./HearthCli.ts";
import { managedProjectChange, threadOfRef } from "./HearthService.ts";
import { hearthCentralInstructions } from "./hearthInstructions.ts";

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

describe("hearthCentralInstructions", () => {
  const base = { bin: "/bin/hearth", store: "/h/store.sqlite", t3Home: "/t3", prompt: "" };

  it("carries the owner's note without its frontmatter, and nothing when there is none", () => {
    const text = hearthCentralInstructions({
      ...base,
      owner: { path: "people/alex.md", text: "---\nname: alex\n---\n\nOne path per concern.\n" },
    });
    expect(text).toContain("From the hearth note `people/alex.md`");
    expect(text).toContain("One path per concern.");
    expect(text).not.toContain("name: alex");
    expect(hearthCentralInstructions({ ...base, owner: null })).not.toContain(
      "How the owner wants work done",
    );
  });
});
