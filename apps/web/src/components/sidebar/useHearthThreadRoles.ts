import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";

import { serverEnvironment } from "../../state/server";
import { hearthThreadRoles, type HearthThreadRole } from "../hearth/hearthGroups";

type HearthThreadRoles = ReadonlyMap<string, HearthThreadRole>;

const NO_ROLES: HearthThreadRoles = new Map();
const NO_ROLES_ATOM = Atom.make(NO_ROLES).pipe(Atom.withLabel("hearth-thread-roles:none"));

const sameRoles = (a: HearthThreadRoles, b: HearthThreadRoles) =>
  JSON.stringify([...a]) === JSON.stringify([...b]);

// The overview is polled; a poll that changes no role keeps the same map, so rows stay put.
const hearthThreadRolesAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get): HearthThreadRoles => {
    const value = AsyncResult.getOrElse(
      get(serverEnvironment.hearthOverview({ environmentId, input: {} })),
      () => null,
    );
    const next = value?.state === "ready" ? hearthThreadRoles(value.overview) : NO_ROLES;
    const previous = Option.getOrNull(get.self<HearthThreadRoles>());
    return previous !== null && sameRoles(previous, next) ? previous : next;
  }).pipe(Atom.withLabel(`hearth-thread-roles:${environmentId}`)),
);

/** Each open lead's thread and its sessions' threads on Hearth's environment, by thread id. */
export function useHearthThreadRoles(environmentId: EnvironmentId | null): HearthThreadRoles {
  return useAtomValue(
    environmentId === null ? NO_ROLES_ATOM : hearthThreadRolesAtom(environmentId),
  );
}

/** A thread's role under its project's lead; Hearth's sessions all live on its environment. */
export const hearthRoleOf = (
  roles: HearthThreadRoles,
  hearthEnvironmentId: EnvironmentId | null,
  thread: { readonly environmentId: EnvironmentId; readonly id: string },
): HearthThreadRole | null =>
  thread.environmentId === hearthEnvironmentId ? (roles.get(thread.id) ?? null) : null;

/** A folder's threads with its lead first, ahead of the preview cut. */
export const withLeadFirst = <T>(
  threads: readonly T[],
  isLead: (thread: T) => boolean,
): readonly T[] => {
  const lead = threads.findIndex(isLead);
  return lead <= 0
    ? threads
    : [threads[lead]!, ...threads.slice(0, lead), ...threads.slice(lead + 1)];
};
