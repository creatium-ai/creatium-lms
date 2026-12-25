import { McpToolGroup } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { type RouteInfo } from '../../http/route.js';
import { CATALOG, groupsWith } from '../catalog.js';

const names = (createApp().locals.routes as RouteInfo[])
  .flatMap(({ mcp }) => mcp ?? [])
  .map(({ name }) => name);

describe('the list of tools for people', () => {
  it('names every tool there is, and none that is gone', () => {
    expect(Object.keys(CATALOG).sort()).toEqual([...names].sort());
  });

  it.each(names)('says of %s which group it is in, what it is called and what it does', (name) => {
    const { group, label, does } = CATALOG[name] ?? {};
    expect(McpToolGroup.options).toContain(group);
    expect(label).toMatch(/^[A-Z][^_]{3,60}$/);
    // Every tool is a GET route until tools that change something have their own flag.
    expect(does).toBe('reads');
  });

  it('gives no two tools the same name', () => {
    const labels = Object.values(CATALOG).map(({ label }) => label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('the groups of some tools', () => {
  it('stand in the order of the pages, each with its tools in the order of the list', () => {
    const groups = groupsWith(['get_lesson_page', 'get_my_progress', 'list_my_courses']);
    expect(groups.map(({ id, tools }) => [id, tools.map(({ name }) => name)])).toEqual([
      ['learning', ['list_my_courses', 'get_my_progress']],
      ['courses', ['get_lesson_page']],
    ]);
    expect(groups[1].tools).toEqual([
      { name: 'get_lesson_page', label: 'Read a written lesson', does: 'reads' },
    ]);
  });

  it('leave out a group that has none of them, and a tool that is not in the list', () => {
    expect(groupsWith(['get_my_progress', 'other']).map(({ id }) => id)).toEqual(['learning']);
    expect(groupsWith([])).toEqual([]);
  });
});
