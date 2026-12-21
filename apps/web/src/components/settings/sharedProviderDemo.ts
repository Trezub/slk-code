import { ProviderDriverKind, ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";

export function sharedProviderDemo(): ReadonlyArray<ServerProvider> {
  return [
    { id: "linked_codex_demo_handheld", name: "Codex · HANDHELD-41211" },
    { id: "linked_codex_demo_workstation", name: "Work · Studio PC" },
  ].map(({ id, name }) => ({
    instanceId: ProviderInstanceId.make(id),
    driver: ProviderDriverKind.make("codex"),
    displayName: name,
    enabled: true,
    installed: true,
    version: "0.179.0",
    status: "ready",
    auth: { status: "authenticated", label: "ChatGPT" },
    checkedAt: "2026-12-21T12:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
  }));
}
