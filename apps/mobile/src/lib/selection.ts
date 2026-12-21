// The rules of multi-select on song lists. Kept free of React Native so they can be unit tested.

// The ticked items that are still in the list and can still be ticked, in list order.
// So a tick on a song that left the list, or was downloaded meanwhile, drops out on its own.
export function pickSelected<T>(items: readonly T[], ids: ReadonlySet<string>, keyOf: (item: T) => string, canSelect: (item: T) => boolean): T[] {
  return items.filter((item) => canSelect(item) && ids.has(keyOf(item)));
}

export function toggled(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
}

export function toggledGroup(ids: ReadonlySet<string>, groupIds: readonly string[]): ReadonlySet<string> {
  const next = new Set(ids);
  if (groupIds.every((id) => ids.has(id))) for (const id of groupIds) next.delete(id);
  else for (const id of groupIds) next.add(id);
  return next;
}
