import { describe, expect, it } from 'vitest';
import { McpSettings, UpdateMcpSettings } from '../index.js';

const input = { enabled: true, claude: false, chatgpt: true, write: false, version: 0 };
describe('MCP organization settings', () => {
  it('accepts preferences and a concurrency version', () => {
    expect(UpdateMcpSettings.parse(input)).toEqual(input);
    expect(
      McpSettings.parse({ ...input, serverEnabled: false, serverWrites: false, url: null }).url,
    ).toBeNull();
  });
  it('takes a page from before the drafts switch, which does not send it', () => {
    const { write: _write, ...older } = input;
    expect(UpdateMcpSettings.safeParse(older).success).toBe(true);
  });
  it.each([
    { enabled: 'false' },
    { version: -1 },
    { version: 1.5 },
    { claude: null },
    { chatgpt: undefined },
    { write: null },
    { serverWrites: true },
    { serverEnabled: true },
    { organisationId: 'other' },
    { url: 'https://invalid.example' },
  ])('rejects invalid or server-owned fields %j', (patch) => {
    expect(UpdateMcpSettings.safeParse({ ...input, ...patch }).success).toBe(false);
  });
});
