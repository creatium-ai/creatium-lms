import { describe, expect, it } from 'vitest';
import { McpConnection } from '../index.js';

const on = { enabled: true, url: 'https://learn.example.org/mcp', providers: ['claude'] };

describe('what a person needs to connect an assistant', () => {
  it('is whether that is possible, with which, and the address', () => {
    expect(McpConnection.parse(on)).toEqual(on);
    const off = { enabled: false, url: null, providers: [] };
    expect(McpConnection.parse(off)).toEqual(off);
  });

  it('says whether the person can change drafts, where the API has tools for that', () => {
    for (const writes of [true, false]) {
      expect(McpConnection.parse({ ...on, writes })).toEqual({ ...on, writes });
    }
  });

  it('never has a setting of the company in it', () => {
    const given = { ...on, version: 4, clientSecret: 'x' };
    expect(McpConnection.parse(given)).toEqual(on);
  });

  it.each([{ url: 'mcp' }, { providers: ['other'] }, { enabled: undefined }, { writes: 'yes' }])(
    'refuses %j',
    (change) => {
      expect(McpConnection.safeParse({ ...on, ...change }).success).toBe(false);
    },
  );
});
