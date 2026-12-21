import type { ProviderInstanceConfig, ServerProvider } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useState } from "react";

import { normalizeProviderAccentColor } from "../../providerInstances";
import { Button } from "../ui/button";
import { DraftInput } from "../ui/draft-input";
import { ProviderAccentColorPicker } from "./ProviderAccentColorPicker";
import { SettingsRow, SettingsSection } from "./settingsLayout";

export function LinkedProviderAppearance(props: {
  provider: ServerProvider;
  appearance: ProviderInstanceConfig | undefined;
  environmentLabel: string;
  readOnly: boolean;
  onChange: (next: ProviderInstanceConfig) => Promise<boolean>;
}) {
  const gt = useGT();
  const [saving, setSaving] = useState(false);
  const displayName = props.appearance?.displayName ?? props.provider.displayName ?? "Codex";
  const accentColor = normalizeProviderAccentColor(
    props.appearance?.accentColor ?? props.provider.accentColor,
  );
  const customized = Boolean(props.appearance?.displayName || props.appearance?.accentColor);
  const save = async (name: string, color: string) => {
    setSaving(true);
    await props.onChange({
      driver: props.provider.driver,
      ...(name.trim() ? { displayName: name.trim() } : {}),
      ...(color ? { accentColor: color } : {}),
    });
    setSaving(false);
  };

  return (
    <SettingsSection title={displayName}>
      <p className="px-4 text-sm text-muted-foreground">
        {gt`Name and color are saved on ${{ environment: props.environmentLabel }}. The original account on the provider machine stays unchanged.`}
      </p>
      <SettingsRow
        title={gt`Display name`}
        control={
          <div
            inert={props.readOnly || saving}
            aria-disabled={props.readOnly || saving || undefined}
            className="flex w-full min-w-0 items-center gap-2 @min-[32rem]/settings-row:w-auto"
          >
            <ProviderAccentColorPicker
              layout="inline"
              displayName={displayName}
              value={accentColor}
              onCommit={(color) => void save(props.appearance?.displayName ?? "", color)}
            />
            <DraftInput
              aria-label={gt`Display name`}
              size="sm"
              className="min-w-0 flex-1 @min-[32rem]/settings-row:w-56"
              value={props.appearance?.displayName ?? ""}
              placeholder={props.provider.displayName ?? "Codex"}
              onCommit={(name) => void save(name, props.appearance?.accentColor ?? "")}
              spellCheck={false}
              dir="auto"
            />
          </div>
        }
      />
      <SettingsRow
        title={gt`Original appearance`}
        description={gt`Restore the shared account's name and default color.`}
      >
        <Button
          variant="outline"
          size="sm"
          disabled={props.readOnly || saving || !customized}
          onClick={() => void save("", "")}
        >
          <T>Reset name and color</T>
        </Button>
      </SettingsRow>
      <p className="px-4 text-sm text-muted-foreground">
        <T>Manage sign-in and setup on the provider machine.</T>
      </p>
    </SettingsSection>
  );
}
