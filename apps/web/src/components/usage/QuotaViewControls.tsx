import { T, useGT } from "gt-react";
import { SlidersHorizontalIcon } from "lucide-react";
import { Switch } from "../ui/switch";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { useQuotaPreferences } from "./quotaPreferences";

export function QuotaViewControls() {
  const gt = useGT();
  const [preferences, setPreferences] = useQuotaPreferences();
  const indicatorItems = [
    { value: "bars", label: gt`Bars` },
    { value: "numbers", label: gt`Percentages` },
    { value: "hidden", label: gt`Hidden` },
  ];
  const demoItems = [
    { value: "0", label: gt`Live data` },
    { value: "3", label: gt`3 demo accounts` },
    { value: "5", label: gt`5 demo accounts` },
  ];
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 pb-5">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">
          <T>Account quotas</T>
        </h2>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Popover>
          <PopoverTrigger
            render={
              <Button size="icon-sm" variant="ghost-muted" aria-label={gt`Quota display options`} />
            }
          >
            <SlidersHorizontalIcon className="size-4" />
          </PopoverTrigger>
          <PopoverPopup align="end" width="md">
            <div className="space-y-4 text-sm">
              {(["composer", "sidebar"] as const).map((location) => {
                const items =
                  location === "sidebar"
                    ? [
                        ...indicatorItems.slice(0, 2),
                        { value: "hover", label: gt`On hover over Usage` },
                        ...indicatorItems.slice(2),
                      ]
                    : indicatorItems;
                const label = location === "composer" ? gt`Composer` : gt`Sidebar`;
                return (
                  <div key={location} className="flex items-center justify-between gap-4">
                    <span>{label}</span>
                    <Select
                      items={items}
                      value={preferences[location]}
                      onValueChange={(value) => {
                        if (location === "sidebar" && value === "hover")
                          setPreferences({ ...preferences, sidebar: "hover" });
                        else if (value === "bars" || value === "numbers" || value === "hidden")
                          setPreferences({ ...preferences, [location]: value });
                      }}
                    >
                      <SelectTrigger size="sm" aria-label={label}>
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
                  </div>
                );
              })}
              <label className="flex items-center justify-between gap-4">
                <span>
                  <T>Model picker</T>
                </span>
                <Switch
                  checked={preferences.picker}
                  onCheckedChange={(picker) => setPreferences({ ...preferences, picker })}
                />
              </label>
            </div>
          </PopoverPopup>
        </Popover>
        {import.meta.env.DEV ? (
          <div className="w-52">
            <Select
              items={demoItems}
              value={String(preferences.demoAccounts)}
              onValueChange={(value) => {
                const demoAccounts = Number(value);
                if (demoAccounts === 0 || demoAccounts === 3 || demoAccounts === 5)
                  setPreferences((previous) => ({ ...previous, demoAccounts }));
              }}
            >
              <SelectTrigger size="sm" aria-label={gt`Demo data`}>
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {demoItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
        ) : null}
      </div>
      {import.meta.env.DEV && preferences.demoAccounts > 0 ? (
        <p role="status" className="w-full text-xs text-warning">
          <T>Demo data. These balances are fictional.</T>
        </p>
      ) : null}
    </div>
  );
}
