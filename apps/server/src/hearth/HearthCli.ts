import { HearthError } from "@t3tools/contracts";
import * as NodeOS from "node:os";
import * as Config from "effect/Config";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import * as ProjectArchiveHook from "../project/ProjectArchiveHook.ts";

export const READ_TIMEOUT = Duration.seconds(15);

const isHearthError = Schema.is(HearthError);
export const failure = (message: string) => new HearthError({ message });

const commandMessage = (cause: unknown) =>
  String(cause).includes("ENOENT")
    ? "The hearth command is not installed."
    : "The hearth command could not run.";

/** Hearth quotes the whole command, brief included, before the reason it failed. */
export const hearthFailure = (stderr: string) => {
  const text = stderr.trim();
  const reason = text.slice(text.lastIndexOf("` failed: ") + 1).replace(/^ failed: /, "");
  return (
    (text.includes("` failed: ") ? reason : text).slice(-2_000) || "The hearth command failed."
  );
};

const optionalEnv = Effect.fn("HearthCli.optionalEnv")(
  function* (name: string) {
    const value = yield* Config.String(name).pipe(Config.option, Config.map(Option.getOrUndefined));
    return value;
  },
  Effect.orElseSucceed(() => undefined),
);

/** The `hearth` command against this server's store, and where it keeps each project's folder. */
export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const home = NodeOS.homedir();
  const store =
    (yield* optionalEnv("HEARTH_STORE")) ?? path.join(config.baseDir, "hearth", "store.sqlite");
  const configuredBin = yield* optionalEnv("HEARTH_BIN");
  const cargoBin = path.join(home, ".cargo/bin/hearth");
  const projectsFolder = path.join(path.dirname(store), "plugins", "agents", "projects");

  const bin = Effect.gen(function* () {
    if (configuredBin !== undefined) return configuredBin;
    const installed = yield* fileSystem.exists(cargoBin).pipe(Effect.orElseSucceed(() => false));
    return installed ? cargoBin : "hearth";
  });

  const run = Effect.fn("HearthCli.run")(function* (
    args: ReadonlyArray<string>,
    timeout: Duration.Duration,
    input?: string,
  ) {
    const program = yield* bin;
    const finished = yield* Effect.gen(function* () {
      const child = yield* spawner.spawn(
        ChildProcess.make(program, [...args], {
          shell: false,
          detached: false,
          stdin: input === undefined ? "ignore" : Stream.make(new TextEncoder().encode(input)),
          stdout: "pipe",
          stderr: "pipe",
          extendEnv: true,
          // `t3` run by Hearth must reach this server, not another install's.
          env: { T3CODE_HOME: config.baseDir },
        }),
      );
      const [stdout, stderr, exitCode] = yield* Effect.all(
        [
          child.stdout.pipe(Stream.decodeText(), Stream.mkString),
          child.stderr.pipe(Stream.decodeText(), Stream.mkString),
          child.exitCode,
        ],
        { concurrency: "unbounded" },
      );
      if (Number(exitCode) !== 0) return yield* failure(hearthFailure(stderr));
      return stdout;
    }).pipe(
      Effect.scoped,
      Effect.timeoutOption(timeout),
      Effect.mapError((cause) => (isHearthError(cause) ? cause : failure(commandMessage(cause)))),
    );
    if (Option.isNone(finished)) return yield* failure("The hearth command timed out.");
    return finished.value;
  });

  /** The folder Hearth's project `id` has as its own T3 project. */
  const managedRoot = (id: string) => path.join(projectsFolder, id);

  /** The Hearth project whose own folder `workspaceRoot` is, if it is one. */
  const managedProjectOf = (workspaceRoot: string): string | undefined => {
    const resolved = path.resolve(workspaceRoot);
    return path.dirname(resolved) === projectsFolder ? path.basename(resolved) : undefined;
  };

  /** Hearth refuses to archive a project while any of its sessions is open. */
  const setArchived = (id: string, archived: boolean) =>
    run(
      ["agents", archived ? "archive" : "unarchive", "--store", store, `--project=${id}`],
      READ_TIMEOUT,
    ).pipe(Effect.asVoid);

  return { store, bin, run, managedRoot, managedProjectOf, setArchived } as const;
});

/**
 * Archiving a Hearth project's own T3 project archives the Hearth project first, by any route:
 * the sidebar, Project settings, the CLI, MCP or the Hearth page.
 */
export const layerProjectArchiveHook = Layer.effect(
  ProjectArchiveHook.ProjectArchiveHook,
  Effect.map(make, (cli) =>
    ProjectArchiveHook.ProjectArchiveHook.of({
      beforeArchive: Effect.fn("HearthCli.beforeArchive")(function* ({ workspaceRoot, archived }) {
        const id = cli.managedProjectOf(workspaceRoot);
        if (id === undefined) return;
        yield* cli
          .setArchived(id, archived)
          .pipe(Effect.mapError((error) => ({ detail: error.message })));
      }),
    }),
  ),
);
