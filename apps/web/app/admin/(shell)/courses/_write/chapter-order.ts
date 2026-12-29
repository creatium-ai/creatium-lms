import type { Chapter } from '@open-lms/contracts';
import type { Drag } from '../_modules/drop';

export function groups(entries: Chapter[]) {
  const result: { main: Chapter; items: Chapter[] }[] = [];
  for (const entry of entries) {
    if (entry.level === 1) {
      result.push({ main: entry, items: [] });
    } else {
      result.at(-1)?.items.push(entry);
    }
  }
  return result;
}

export function dropChapter(entries: Chapter[], drag: Drag): Chapter[] {
  const rows = groups(entries);
  if (drag.of === 'module') {
    const at = rows.findIndex((row) => row.main.id === drag.key);
    if (at < 0) {
      return entries;
    }
    rows.splice(drag.index, 0, ...rows.splice(at, 1));
  } else {
    const target = rows.find((row) => row.main.id === drag.place.moduleKey);
    const entry = entries.find((e) => e.id === drag.key);
    if (!target || entry?.level !== 2) {
      return entries;
    }
    for (const row of rows) {
      row.items = row.items.filter((e) => e !== entry);
    }
    target.items.splice(drag.place.index, 0, entry);
  }
  return rows.flatMap(({ main, items }) => [main, ...items]);
}

export function move(entries: Chapter[], at: number, step: number): Chapter[] {
  const entry = entries[at]!;
  const rows = groups(entries);
  const parent = rows.find((row) => row.items.includes(entry));
  const siblings = parent?.items ?? rows.map((row) => row.main);
  const index = siblings.indexOf(entry) + step;
  if (!siblings[index]) {
    return entries;
  }
  const held = { key: entry.id, shift: 0 };
  return dropChapter(
    entries,
    parent
      ? { ...held, of: 'item', place: { moduleKey: parent.main.id, index } }
      : { ...held, of: 'module', index },
  );
}

export function insert(entries: Chapter[], at: number, entry: Chapter): Chapter[] {
  const next = entries.slice();
  let place = at + 1;
  if (entry.level === 1 || entries[at]?.level === 1) {
    while (next[place]?.level === 2) {
      place += 1;
    }
  }
  next.splice(place, 0, entry);
  return next;
}

export function family(entries: Chapter[], at: number): Chapter[] {
  const row = groups(entries).find(({ main }) => main === entries[at]);
  return row ? [row.main, ...row.items] : entries.slice(at, at + 1);
}

// Demoting a parent would leave its children three levels deep.
export function changeLevel(entries: Chapter[], at: number): Chapter[] {
  if (at === 0 || family(entries, at).length > 1) {
    return entries;
  }
  return entries.map((entry, i) =>
    at === i ? { ...entry, level: entry.level === 1 ? 2 : 1 } : entry,
  );
}
