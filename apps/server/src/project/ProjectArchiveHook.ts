import type { ProjectId } from "@t3tools/contracts";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

/**
 * Asked before a project is archived or brought back, so whatever else owns the project's folder
 * archives with it, or refuses, and the project stays as it was. ProjectService reads it when
 * provided; without one, archiving only changes the project.
 */
export class ProjectArchiveHook extends Context.Service<
  ProjectArchiveHook,
  {
    readonly beforeArchive: (input: {
      readonly projectId: ProjectId;
      readonly workspaceRoot: string;
      readonly archived: boolean;
    }) => Effect.Effect<void, { readonly detail: string }>;
  }
>()("t3/project/ProjectArchiveHook") {}
