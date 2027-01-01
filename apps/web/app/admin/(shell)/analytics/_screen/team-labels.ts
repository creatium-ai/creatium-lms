interface Team {
  id: string;
  name: string;
}

/** Synced teams can share a name, even under the same parent. Only count visible differences. */
export function teamLabels<T extends Team>(teams: readonly T[], path?: (team: T) => string) {
  const place = (team: T) => JSON.stringify([team.name, path?.(team)]);
  const groups = new Map<string, Set<string>>();
  for (const team of teams) {
    const key = place(team);
    const ids = groups.get(key) ?? new Set<string>();
    ids.add(team.id);
    groups.set(key, ids);
  }
  return (team: T): string => {
    const ids = groups.get(place(team));
    if (!ids || ids.size < 2) {
      return team.name;
    }
    const short = team.id.slice(0, 8);
    const shared = [...ids].some((id) => id !== team.id && id.startsWith(short));
    return `${team.name} (${shared ? team.id : short})`;
  };
}
