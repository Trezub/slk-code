import { useGT } from "gt-react";
import { MonitorIcon } from "lucide-react";
import { useEnvironmentIdentities, useEnvironmentMachines } from "../../state/environments";
import { useUiStateStore } from "../../uiStateStore";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { Menu, MenuCheckboxItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";

export function SidebarEnvironmentFilter({ onChange }: { onChange: () => void }) {
  const gt = useGT();
  const environments = useEnvironmentIdentities();
  const machines = useEnvironmentMachines();
  const selectedIds = useUiStateStore((state) => state.sidebarEnvironmentIds);
  const setEnvironmentIds = useUiStateStore((state) => state.setSidebarEnvironmentIds);
  const selected = environments.filter((environment) =>
    selectedIds.includes(environment.environmentId),
  );
  const all = selected.length === 0;
  const label = all
    ? gt("All environments")
    : selected.map((environment) => environment.label).join(", ");
  if (environments.length < 2 && selectedIds.length === 0) return null;
  const select = (ids: string[]) => {
    setEnvironmentIds(ids);
    onChange();
  };
  return (
    <Menu>
      <MenuTrigger
        render={
          <SidebarHeaderIconButton
            label={gt("Environments: {environments}", { environments: label })}
          />
        }
      >
        <MonitorIcon className={all ? "size-4" : "size-4 text-primary"} />
      </MenuTrigger>
      <MenuPopup align="start">
        <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
          {gt("Environments")}
        </div>
        <MenuCheckboxItem checked={all} closeOnClick={false} onCheckedChange={() => select([])}>
          {gt("All environments")}
        </MenuCheckboxItem>
        <MenuSeparator />
        {environments.map((environment) => (
          <MenuCheckboxItem
            key={environment.environmentId}
            checked={!all && selectedIds.includes(environment.environmentId)}
            closeOnClick={false}
            onCheckedChange={(checked) =>
              select(
                checked
                  ? [...selected.map((entry) => entry.environmentId), environment.environmentId]
                  : selectedIds.filter((id) => id !== environment.environmentId),
              )
            }
          >
            <span className="flex min-w-0 items-center gap-2">
              <EnvironmentMachineIcon
                kind={machines.get(environment.environmentId) ?? "server"}
                className="size-4"
              />
              <span className="truncate">{environment.label}</span>
            </span>
          </MenuCheckboxItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}
