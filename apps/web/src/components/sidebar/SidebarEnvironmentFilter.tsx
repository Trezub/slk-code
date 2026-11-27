import { useGT } from "gt-react";
import { MonitorIcon } from "lucide-react";
import { useEnvironmentIdentities } from "../../state/environments";
import { useUiStateStore } from "../../uiStateStore";
import {
  Combobox,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxTrigger,
} from "../ui/combobox";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";

export function SidebarEnvironmentFilter({ onChange }: { onChange: () => void }) {
  const gt = useGT();
  const environments = useEnvironmentIdentities();
  const selectedId = useUiStateStore((state) => state.sidebarEnvironmentId);
  const setEnvironmentId = useUiStateStore((state) => state.setSidebarEnvironmentId);
  const items = [
    { value: "all", label: gt("All machines") },
    ...environments.map((environment) => ({
      value: environment.environmentId,
      label: environment.label,
    })),
  ];
  const selected = items.find((item) => item.value === selectedId) ?? items[0]!;
  if (environments.length < 2 && selectedId === null) return null;
  return (
    <Combobox
      items={items}
      value={selected}
      itemToStringLabel={(item) => item.label}
      isItemEqualToValue={(a, b) => a.value === b.value}
      onValueChange={(item) => {
        if (!item) return;
        setEnvironmentId(item.value === "all" ? null : item.value);
        onChange();
      }}
    >
      <ComboboxTrigger
        render={
          <SidebarHeaderIconButton label={gt("Machines: {machine}", { machine: selected.label })} />
        }
      >
        <MonitorIcon className={selected.value === "all" ? "size-4" : "size-4 text-primary"} />
      </ComboboxTrigger>
      <ComboboxPopup align="start">
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item.value} value={item}>
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}
