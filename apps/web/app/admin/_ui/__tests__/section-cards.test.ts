import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADMIN_MENU, entriesOf } from '../../_menu/menu';
import { SECTION_CARDS } from '../section-cards';

const PUBLIC = path.resolve(import.meta.dirname, '../../../../public');
const pages = entriesOf(ADMIN_MENU).filter((entry) => entry.section);

describe('the cards of the menu panels', () => {
  it('has one for each page of a section, and no other', () => {
    expect(Object.keys(SECTION_CARDS).sort()).toEqual(pages.map(({ key }) => key).sort());
  });

  it.each(Object.entries(SECTION_CARDS))('%s: its photo is there', (_key, { photo }) => {
    expect(existsSync(path.join(PUBLIC, photo))).toBe(true);
  });

  it.each(Object.entries(SECTION_CARDS))('%s: its line fits two short rows', (_key, { line }) => {
    expect(line.length).toBeLessThanOrEqual(56);
  });
});
