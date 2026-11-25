import {
  type ModelSelection,
  type ProjectId,
  resolveProjectProviderInstanceEnabled,
  type ServerProvider,
  type ServerSettings,
} from "@t3tools/contracts";

/** What a new thread starts with when nothing chose a model, as the composer does. */
export const readyModelSelection = (
  providers: ReadonlyArray<ServerProvider>,
  settings: Pick<ServerSettings, "providerInstances" | "projectSettingsOverrides">,
  projectId: ProjectId | null,
): ModelSelection | null => {
  const provider = providers.find(
    (item) =>
      item.enabled &&
      item.installed &&
      item.auth.status !== "unauthenticated" &&
      item.models.length > 0 &&
      resolveProjectProviderInstanceEnabled(settings, projectId, item.instanceId),
  );
  const model =
    provider?.models.find((item) => item.isDefault === true && !item.isCustom) ??
    provider?.models.find((item) => !item.isCustom) ??
    provider?.models[0];
  return provider === undefined || model === undefined
    ? null
    : { instanceId: provider.instanceId, model: model.slug };
};
