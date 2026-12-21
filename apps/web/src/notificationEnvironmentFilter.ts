export function notificationEnvironmentSelected(
  environmentId: string,
  excludedIds: readonly string[],
  _knownIds: readonly string[],
) {
  return !excludedIds.includes(environmentId);
}
