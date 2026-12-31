import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as db from '../index.js';
import { migrationsFolder } from '../index.js';

describe('migrationsFolder', () => {
  it('points at the generated migrations', () => {
    expect(existsSync(`${migrationsFolder}/meta/_journal.json`)).toBe(true);
    expect(readdirSync(migrationsFolder).some((f) => f.endsWith('.sql'))).toBe(true);
  });

  it('lists migrations with strictly increasing timestamps', () => {
    const { entries } = JSON.parse(
      readFileSync(`${migrationsFolder}/meta/_journal.json`, 'utf8'),
    ) as { entries: { tag: string; when: number }[] };
    expect(
      entries.length,
      'The migration journal must contain its shipped history',
    ).toBeGreaterThan(0);
    const outOfOrder = entries.flatMap((entry, index) => {
      if (!Number.isSafeInteger(entry.when)) {
        return [`${entry.tag} has a missing or invalid timestamp`];
      }
      const previous = entries[index - 1];
      return previous && entry.when <= previous.when
        ? [`${entry.tag} (${entry.when}) must be newer than ${previous.tag} (${previous.when})`]
        : [];
    });

    expect(
      outOfOrder,
      'An upgrade skips migrations with timestamps at or before its last run',
    ).toEqual([]);
  });
});

describe('changing a role over a unit, from outside the package', () => {
  it('is offered in the form that first asks whether the actor may change the person', () => {
    expect(typeof db.giveUnitRoleAs).toBe('function');
    expect(typeof db.removeUnitRoleAs).toBe('function');
  });

  it('is not offered without that check', () => {
    expect(Object.keys(db)).not.toContain('giveUnitRole');
    expect(Object.keys(db)).not.toContain('removeUnitRole');
  });

  it('still offers placing a person in a unit, which has no such check to skip', () => {
    expect(typeof db.addUnitMember).toBe('function');
    expect(typeof db.removeUnitMember).toBe('function');
  });
});
