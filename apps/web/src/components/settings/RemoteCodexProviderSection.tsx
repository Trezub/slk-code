import { useGT, T } from "gt-react";
import { useState } from "react";
import { EnvironmentId } from "@t3tools/contracts";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { useLinkedEnvironments } from "../../state/peerLinks";
import { Select, SelectTrigger, SelectValue, SelectPopup, SelectItem } from "../ui/select";
import { Input } from "../ui/input";
import { SettingsRow } from "./settingsLayout";

export function RemoteCodexProviderSection(props: {
  environmentId: EnvironmentId;
  config: unknown;
  readOnly: boolean;
  onChange: (config: Record<string, unknown>) => Promise<boolean>;
}) {
  const gt = useGT();
  const links = useLinkedEnvironments(props.environmentId);
  const config = props.config !== null && typeof props.config === "object" ? props.config : {};
  const source =
    "remoteEnvironmentId" in config && typeof config.remoteEnvironmentId === "string"
      ? config.remoteEnvironmentId
      : "";
  const remoteInstance =
    "remoteInstanceId" in config && typeof config.remoteInstanceId === "string"
      ? config.remoteInstanceId
      : "codex";
  const [saving, setSaving] = useState(false);
  const save = async (patch: Record<string, unknown>) => {
    setSaving(true);
    await settlePromise(() => props.onChange({ ...config, ...patch }));
    setSaving(false);
  };
  const items = [
    { value: "local", label: gt("This machine") },
    ...[...links].map(([value, label]) => ({ value, label })),
    ...(source && !links.has(EnvironmentId.make(source)) ? [{ value: source, label: source }] : []),
  ];
  return (
    <>
      <SettingsRow
        title={gt("Provider machine")}
        description={gt(
          "Use your Codex account on a linked machine. Files and commands stay on this machine. The link must allow full access.",
        )}
      >
        <Select
          items={items}
          value={source || "local"}
          disabled={props.readOnly || saving}
          onValueChange={(value) => {
            if (value)
              void save({
                remoteEnvironmentId: value === "local" ? "" : value,
                remoteInstanceId: remoteInstance,
              });
          }}
        >
          <SelectTrigger aria-label={gt("Provider machine")}>
            <SelectValue />
          </SelectTrigger>
          <SelectPopup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </SettingsRow>
      {source ? (
        <SettingsRow
          title={gt("Remote provider instance")}
          description={gt(
            "Use codex for the default account, or the instance ID configured on the provider machine.",
          )}
        >
          <Input
            key={`${source}:${remoteInstance}`}
            defaultValue={remoteInstance}
            aria-label={gt("Remote provider instance")}
            disabled={props.readOnly || saving}
            onBlur={(event) => {
              const value = event.currentTarget.value.trim() || "codex";
              if (value !== remoteInstance) void save({ remoteInstanceId: value });
            }}
          />
        </SettingsRow>
      ) : null}
      {saving ? (
        <p role="status" className="px-4 text-sm text-muted-foreground">
          <T>Saving provider machine…</T>
        </p>
      ) : null}
    </>
  );
}
