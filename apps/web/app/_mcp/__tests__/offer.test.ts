import type { McpConnection } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { offerOf } from '../offer';

const url = 'https://learn.example.org/mcp';
const on: McpConnection = { enabled: true, url, providers: ['claude'] };

describe('what a person can connect', () => {
  it('is the assistants that are on and their address, with the tools where the API names them', () => {
    expect(offerOf(on)).toEqual({ url, assistants: ['claude'] });
    const groups = [{ id: 'learning' as const, tools: [] }];
    expect(offerOf({ ...on, groups })).toEqual({ url, assistants: ['claude'], groups });
  });

  it.each([
    ['assistants are off', { enabled: false }],
    ['there is no address', { url: null }],
    ['neither assistant is on', { providers: [] }],
  ])('is nothing while %s', (_why, change) => {
    expect(offerOf({ ...on, ...change })).toBeNull();
  });
});
