import { describe, expect, it } from 'vitest';
import { McpConnection, McpSettings, McpToolGroup, UpdateMcpSettings } from '../index.js';

const TOOLS = [{ name: 'get_my_progress', label: 'See how far you are', does: 'reads' }];
const CONNECTION = { enabled: true, url: 'https://learn.example.org/mcp', providers: ['claude'] };
const SAVED = { enabled: true, claude: true, chatgpt: true, version: 2 };
const SETTINGS = { ...SAVED, serverEnabled: true, url: null };

describe('the groups of tools an assistant gets', () => {
  it('stand in one order everywhere', () => {
    expect(McpToolGroup.options).toEqual(['learning', 'courses', 'people', 'progress']);
  });

  it('are in the settings with their switch and their tools', () => {
    const groups = [{ id: 'learning', on: false, tools: TOOLS }];
    expect(McpSettings.parse({ ...SETTINGS, groups }).groups).toEqual(groups);
  });

  it('are in what one person can connect, without the switch', () => {
    const groups = [{ id: 'learning', tools: TOOLS }];
    const given = { ...CONNECTION, groups: [{ ...groups[0], on: true }] };
    expect(McpConnection.parse(given)).toEqual({ ...CONNECTION, groups });
  });

  it('may be missing, as in the answer of an older API', () => {
    expect(McpSettings.parse(SETTINGS)).toEqual(SETTINGS);
    expect(McpConnection.parse(CONNECTION)).toEqual(CONNECTION);
  });

  it('do not break the page of a web app that knows less than the API', () => {
    expect(McpSettings.parse({ ...SETTINGS, later: 1 })).toEqual(SETTINGS);
  });

  it.each([{ id: 'other' }, { on: 'yes' }, { tools: [{ ...TOOLS[0], does: 'deletes' }] }])(
    'are refused with %j',
    (change) => {
      const group = { id: 'learning', on: true, tools: TOOLS, ...change };
      expect(McpSettings.safeParse({ ...SETTINGS, groups: [group] }).success).toBe(false);
    },
  );
});

describe('turning groups off', () => {
  it('names every group that is off, or leaves them all as they are', () => {
    expect(UpdateMcpSettings.parse(SAVED)).toEqual(SAVED);
    for (const groupsOff of [[], ['people', 'progress']]) {
      expect(UpdateMcpSettings.parse({ ...SAVED, groupsOff }).groupsOff).toEqual(groupsOff);
    }
  });

  it.each([{ groupsOff: ['other'] }, { groupsOff: ['people', 'people'] }, { groupsOff: null }])(
    'refuses %j',
    (change) => {
      expect(UpdateMcpSettings.safeParse({ ...SAVED, ...change }).success).toBe(false);
    },
  );
});
