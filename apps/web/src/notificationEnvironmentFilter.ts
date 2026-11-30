export function notificationEnvironmentSelected(
  environmentId: string,
  selectedIds: readonly string[],
  knownIds: readonly string[],
) {
  return !selectedIds.some((id) => knownIds.includes(id)) || selectedIds.includes(environmentId);
}
