import { assert, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ProjectId } from "@t3tools/contracts";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as ProjectArchiveHook from "../project/ProjectArchiveHook.ts";
import * as HearthCli from "./HearthCli.ts";

it.effect(
  "archives the Hearth project whose own folder a T3 project is, and passes on its refusal",
  () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-hearth-cli-" });
      const store = path.join(dir, "hearth", "store.sqlite");
      const log = path.join(dir, "calls.log");
      const bin = path.join(dir, "hearth");
      // Refuses like Hearth does for a project with an open session.
      yield* fileSystem.writeFileString(
        bin,
        [
          "#!/bin/sh",
          `echo "$*" >> '${log}'`,
          'case "$*" in *--project=busy*)',
          '  echo "hearth: \\`agents archive\\` failed: project \\`busy\\` still has 1 open sessions" >&2',
          "  exit 1;;",
          "esac",
          "",
        ].join("\n"),
      );
      yield* fileSystem.chmod(bin, 0o755);
      const hook = yield* ProjectArchiveHook.ProjectArchiveHook.pipe(
        Effect.provide(
          HearthCli.layerProjectArchiveHook.pipe(
            Layer.provide(
              ConfigProvider.layer(
                ConfigProvider.fromEnv({ env: { HEARTH_BIN: bin, HEARTH_STORE: store } }),
              ),
            ),
          ),
        ),
      );
      const projects = path.join(dir, "hearth", "plugins", "agents", "projects");
      const archive = (workspaceRoot: string, archived: boolean) =>
        hook.beforeArchive({ projectId: ProjectId.make("project"), workspaceRoot, archived });

      yield* archive(path.join(projects, "taxes"), true);
      // A project in any other folder is not Hearth's to archive.
      yield* archive(path.join(dir, "dev", "taxes"), true);
      yield* archive(path.join(projects, "taxes", "nested"), true);
      yield* archive(path.join(projects, "taxes"), false);
      const refused = yield* Effect.flip(archive(path.join(projects, "busy"), true));

      assert.equal(refused.detail, "project `busy` still has 1 open sessions");
      assert.deepEqual((yield* fileSystem.readFileString(log)).trim().split("\n"), [
        `agents archive --store ${store} --project=taxes`,
        `agents unarchive --store ${store} --project=taxes`,
        `agents archive --store ${store} --project=busy`,
      ]);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        ServerConfig.layerTest(process.cwd(), { prefix: "hearth-cli-test-" }).pipe(
          Layer.provideMerge(NodeServices.layer),
        ),
      ),
    ),
);
