/** Everyone who is, over others or not, their own manager. `links` goes from a person to theirs. */
export function inLoops(links: ReadonlyMap<string, string>): Set<string> {
  const loops = new Set<string>();
  const done = new Set<string>();
  for (const start of links.keys()) {
    const trail = new Map<string, number>();
    let at: string | undefined = start;
    while (at !== undefined && !done.has(at) && !trail.has(at)) {
      trail.set(at, trail.size);
      at = links.get(at);
    }
    const from = at === undefined ? undefined : trail.get(at);
    for (const [id, place] of trail) {
      done.add(id);
      if (from !== undefined && place >= from) {
        loops.add(id);
      }
    }
  }
  return loops;
}
