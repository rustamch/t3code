import { createMemoryHistory } from "@tanstack/react-router";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { AppRoot } from "~/AppRoot";
// The thread route loads ChatView lazily; its first transform would eat the test's timeout.
import "~/components/ChatView";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import {
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../../test/fakeEnvironment";
import { render } from "../../test/render";

// The socket is the only fake layer.
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

vi.mock(import("~/rpc/requestLatencyState"), async (original) => ({
  ...(await original()),
  trackRpcRequestSent: () => {},
}));

it("offers snooze on an active thread row inside a boring sidebar folder", async () => {
  await page.viewport(1400, 900);
  const thread = threadWithHistory("snoozable", 1);
  using _environment = installFakeEnvironment([thread]);
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    boringSidebarEnabled: true,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  const router = getRouter(createMemoryHistory({ initialEntries: ["/"] }));
  await router.load();
  await using _app = await render(<AppRoot router={router} />, { router: false });
  const row = page.getByTestId("sidebar-row-folder").filter({ hasText: thread.title });
  await expect.element(row.getByRole("button", { name: "Settle thread" })).toBeInTheDocument();
  await expect.element(row.getByRole("button", { name: "Snooze thread" })).toBeInTheDocument();

  // Hovered, the actions keep the slot's height and the hidden status label takes no clicks.
  await userEvent.hover(row);
  const settle = row.getByRole("button", { name: "Settle thread" }).element();
  const label = settle.parentElement?.previousElementSibling;
  expect(label && getComputedStyle(label).pointerEvents).toBe("none");
  for (const name of ["Settle thread", "Snooze thread"]) {
    expect(row.getByRole("button", { name }).element().getBoundingClientRect().height).toBe(24);
  }
});

it("pins a project's Hearth lead first as Lead, with what it needs, and its sessions under it", async () => {
  await page.viewport(1400, 900);
  const solo = threadWithHistory("solo", 1);
  const worker = threadWithHistory("worker", 1);
  // Last by id, so only the pin puts it first.
  const lead = threadWithHistory("zz-lead", 1);
  const agent = (thread: typeof lead, role: string | null, status: "working" | "blocked") => ({
    ref: `t3:${thread.id}`,
    link: null,
    project: "app",
    title: thread.title,
    purpose: "p",
    status,
    branch: null,
    launched_at: "2026-12-01T00:00:00Z",
    path: `agents/${thread.id}.md`,
    role,
  });
  using _environment = installFakeEnvironment([lead, solo, worker], {
    hearthOverview: {
      schema: "hearth.overview/1",
      owner: "alex",
      coordinator: null,
      projects: [],
      agents: [agent(lead, "lead", "blocked"), agent(worker, null, "working")],
      inbox: [
        {
          kind: "blocked",
          title: lead.title,
          detail: "OK to push 2 branches",
          project: "app",
          path: `agents/${lead.id}.md`,
          link: null,
          ref: `t3:${lead.id}`,
          at: null,
        },
      ],
    },
  });
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    boringSidebarEnabled: true,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  const router = getRouter(createMemoryHistory({ initialEntries: ["/"] }));
  await router.load();
  await using _app = await render(<AppRoot router={router} />, { router: false });

  const leadRow = page.getByRole("button", { name: /^Lead: Thread zz-lead/ });
  await expect.element(leadRow.getByText("Lead", { exact: true })).toBeInTheDocument();
  await expect
    .element(leadRow.getByText("Needs you: OK to push 2 branches", { exact: true }))
    .toBeInTheDocument();
  // The stored title is kept for the label; the row itself names the role.
  expect(leadRow.element().textContent).not.toContain("Thread zz-lead");
  const rows = page.getByTestId("sidebar-row-folder").elements();
  expect(rows[0]).toBe(leadRow.element());
  expect(rows).toHaveLength(3);
  const workerRow = page.getByTestId("sidebar-row-folder").filter({ hasText: worker.title });
  const soloRow = page.getByTestId("sidebar-row-folder").filter({ hasText: solo.title });
  // Its session sits one step in; a thread Hearth did not launch stays where it was.
  expect(workerRow.element().className).toContain("ps-12");
  expect(soloRow.element().className).not.toContain("ps-12");
});
