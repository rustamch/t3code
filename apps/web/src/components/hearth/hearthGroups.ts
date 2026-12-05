import type {
  HearthAgent,
  HearthInboxItem,
  HearthOverview,
  HearthProject,
} from "@t3tools/contracts";

export interface HearthProjectGroup {
  readonly id: string;
  readonly project: HearthProject | null;
  readonly agents: ReadonlyArray<HearthAgent>;
  readonly inbox: ReadonlyArray<HearthInboxItem>;
}

export const RANDOM_PROJECT_ID = "random";
export const ARCHIVED_STATUS = "archived";

export const isArchived = (group: HearthProjectGroup) => group.project?.status === ARCHIVED_STATUS;

const OPEN_STATUS = new Set(["launched", "working", "blocked"]);

export const isOpenAgent = (agent: HearthAgent) => OPEN_STATUS.has(agent.status);

/**
 * Every project once, active work first, plus any id only a session or inbox item names.
 * Archived projects, and their old sessions, show only when asked for, last.
 */
export function groupHearthOverview(
  overview: HearthOverview,
  options: { readonly showArchived: boolean } = { showArchived: false },
): ReadonlyArray<HearthProjectGroup> {
  const ids = new Set(overview.projects.map((project) => project.id));
  for (const agent of overview.agents) ids.add(agent.project);
  for (const item of overview.inbox) if (item.project !== null) ids.add(item.project);
  const groups = [...ids].map((id) => ({
    id,
    project: overview.projects.find((project) => project.id === id) ?? null,
    agents: overview.agents.filter((agent) => agent.project === id),
    inbox: overview.inbox.filter((item) => item.project === id),
  }));
  const rank = (group: HearthProjectGroup) =>
    isArchived(group)
      ? 4
      : group.id === RANDOM_PROJECT_ID
        ? -1
        : group.inbox.length > 0
          ? 0
          : group.agents.some(isOpenAgent)
            ? 1
            : group.project?.status === "active"
              ? 2
              : 3;
  return groups
    .filter((group) => options.showArchived || !isArchived(group))
    .toSorted((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
}

/** A session title from a one-line task. */
export function quickLaunchTitle(task: string) {
  const line = task.trim().split("\n", 1)[0] ?? "";
  return line.length <= 60 ? line : `${line.slice(0, 59).trimEnd()}…`;
}

/** The thread id in a `t3:<id>` session ref, or null for a session outside T3. */
export const hearthThreadId = (ref: string | null) =>
  ref?.startsWith("t3:") && ref.length > 3 ? ref.slice(3) : null;

/** The role `hearth agents launch --lead` records. */
const LEAD_ROLE = "lead";

export type HearthLeadState =
  | { readonly kind: "running"; readonly sessions: number }
  | { readonly kind: "blocked"; readonly reason: string | null };

/** Where a thread sits under its project's lead. */
export type HearthThreadRole =
  | { readonly kind: "lead"; readonly state: HearthLeadState }
  | { readonly kind: "session" };

const SESSION_ROLE: HearthThreadRole = { kind: "session" };

/**
 * Each open lead's thread, and the threads of the sessions that report to it: every other
 * session of its project. Keyed by thread id.
 */
export function hearthThreadRoles(overview: HearthOverview): ReadonlyMap<string, HearthThreadRole> {
  const roles = new Map<string, HearthThreadRole>();
  for (const lead of overview.agents) {
    const leadThreadId = hearthThreadId(lead.ref);
    if (lead.role !== LEAD_ROLE || !isOpenAgent(lead) || leadThreadId === null) continue;
    const sessions = overview.agents.filter(
      (agent) => agent.project === lead.project && agent.ref !== lead.ref,
    );
    for (const session of sessions) {
      const threadId = hearthThreadId(session.ref);
      if (threadId !== null) roles.set(threadId, SESSION_ROLE);
    }
    const state: HearthLeadState =
      lead.status === "blocked"
        ? {
            kind: "blocked",
            reason:
              overview.inbox.find((item) => item.kind === "blocked" && item.ref === lead.ref)
                ?.detail ?? null,
          }
        : { kind: "running", sessions: sessions.filter(isOpenAgent).length };
    roles.set(leadThreadId, { kind: "lead", state });
  }
  return roles;
}
