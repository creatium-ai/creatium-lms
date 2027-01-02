// @vitest-environment node
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { readAiCoachToEdit } from '../../../../../_api/ai-coach';
import { fetchAiProviders } from '../../../../../_api/ai-provider';
import { fetchBadges } from '../../../../../_api/badges';
import { fetchPolicies } from '../../../../../_api/company-policies';
import { fetchBackupSettings } from '../../../../../_api/course-backups';
import { fetchConnectorApps } from '../../../../../_api/connector-apps';
import { fetchCommunitySettings } from '../../../../../_api/community';
import { fetchCreatium } from '../../../../../_api/creatium';
import { fetchMeetingServer } from '../../../../../_api/meeting-server';
import { fetchLtiTools } from '../../../../../_api/lti-tools';
import { loadMailSettings } from '../../../../../_api/mail';
import { fetchMcpSettings } from '../../../../../_api/mcp-settings';
import { fetchMessageSettings } from '../../../../../_api/messages';
import { fetchSetup } from '../../../../../_api/setup';
import { fetchWebhooks } from '../../../../../_api/webhooks';
import { rowStatesOf } from '../states';

vi.mock('../../../../../_api/ai-coach', () => ({ readAiCoachToEdit: vi.fn() }));
vi.mock('../../../../../_api/ai-provider', () => ({ fetchAiProviders: vi.fn() }));
vi.mock('../../../../../_api/badges', () => ({ fetchBadges: vi.fn() }));
vi.mock('../../../../../_api/company-policies', () => ({ fetchPolicies: vi.fn() }));
vi.mock('../../../../../_api/course-backups', () => ({ fetchBackupSettings: vi.fn() }));
vi.mock('../../../../../_api/connector-apps', () => ({ fetchConnectorApps: vi.fn() }));
vi.mock('../../../../../_api/community', () => ({ fetchCommunitySettings: vi.fn() }));
vi.mock('../../../../../_api/creatium', () => ({ fetchCreatium: vi.fn() }));
vi.mock('../../../../../_api/meeting-server', () => ({ fetchMeetingServer: vi.fn() }));
vi.mock('../../../../../_api/lti-tools', () => ({ fetchLtiTools: vi.fn() }));
vi.mock('../../../../../_api/mail', () => ({ loadMailSettings: vi.fn() }));
vi.mock('../../../../../_api/mcp-settings', () => ({ fetchMcpSettings: vi.fn() }));
vi.mock('../../../../../_api/messages', () => ({ fetchMessageSettings: vi.fn() }));
vi.mock('../../../../../_api/setup', () => ({ fetchSetup: vi.fn() }));
vi.mock('../../../../../_api/webhooks', () => ({ fetchWebhooks: vi.fn() }));

const READERS: Record<string, unknown> = {
  general: fetchSetup,
  policies: fetchPolicies,
  badges: fetchBadges,
  messages: fetchMessageSettings,
  community: fetchCommunitySettings,
  email: loadMailSettings,
  'course-files': fetchBackupSettings,
  ai: fetchAiProviders,
  'ai-coach': readAiCoachToEdit,
  creatium: fetchCreatium,
  connectors: fetchConnectorApps,
  mcp: fetchMcpSettings,
  meetings: fetchMeetingServer,
  'outside-tools': fetchLtiTools,
  webhooks: fetchWebhooks,
};
const KEYS = Object.keys(READERS);
const readerOf = (key: string) => READERS[key] as Mock;
const answers = (key: string, answer: unknown) => readerOf(key).mockResolvedValue(answer);
const stateOf = (key: string) => rowStatesOf([key])[key];
const SENDER = 'hello@example.org';
const app = (uses: 'own' | 'ready_made' | null) => ({ uses });

beforeEach(() => vi.resetAllMocks());

describe('how a settings page stands', () => {
  it.each<[string, unknown, string]>([
    ['general', { name: 'North School' }, 'North School'],
    ['policies', { items: [] }, 'None'],
    ['policies', { items: [{ version: 0 }, { version: 2 }] }, '1 published'],
    ['policies', { items: [{ version: 2, stoppedAt: '2027-01-01T10:00:00Z' }] }, 'None'],
    ['badges', { items: [] }, 'None'],
    ['badges', { items: [{}] }, '1 badge'],
    ['badges', { items: [{}, {}] }, '2 badges'],
    ['messages', { enabled: false, reports: 0 }, 'Off'],
    ['messages', { enabled: true, reports: 0 }, 'On'],
    ['messages', { enabled: false, reports: 2 }, '2 reported'],
    ['community', { enabled: false }, 'Off'],
    ['community', { enabled: true }, 'On'],
    ['email', { source: 'none' }, 'Not set up'],
    ['email', { source: 'server' }, 'Set on the server'],
    ['email', { source: 'saved', settings: { fromAddress: SENDER } }, SENDER],
    [
      'email',
      { source: 'saved', settings: { fromAddress: SENDER, passwordLost: true } },
      'Needs its password again',
    ],
    ['course-files', { every: null }, 'Off'],
    ['course-files', { every: 'weekly' }, 'Weekly'],
    ['course-files', { every: 'monthly' }, 'Monthly'],
    ['ai', { status: 'ready', inUse: 'openai' }, 'OpenAI'],
    ['ai', { status: 'ready', inUse: null }, 'Not set up'],
    ['ai', { status: 'no_secrets_key', inUse: null }, 'Not set up'],
    ['ai-coach', { isOn: true }, 'On'],
    ['ai-coach', { isOn: false }, 'Off'],
    ['connectors', { items: [app('own'), app(null), app('ready_made')] }, '2 connected'],
    ['creatium', { status: 'ready', key: { unreadable: false } }, 'Key saved'],
    ['creatium', { status: 'ready', key: { unreadable: true } }, 'Not set up'],
    ['creatium', { status: 'ready', key: null }, 'Not set up'],
    ['connectors', { items: [app(null)] }, 'None'],
    ['mcp', { serverEnabled: true, enabled: true }, 'On'],
    ['mcp', { serverEnabled: true, enabled: false }, 'Off'],
    ['mcp', { serverEnabled: false, enabled: true }, 'Off'],
    ['meetings', { status: 'ready', server: { unreadable: false } }, 'Connected'],
    ['meetings', { status: 'ready', server: { unreadable: true } }, 'Not set up'],
    ['meetings', { status: 'ready', server: null }, 'Not set up'],
    ['outside-tools', { items: [] }, 'None'],
    ['outside-tools', { items: [{}] }, '1 tool'],
    ['outside-tools', { items: [{}, {}] }, '2 tools'],
    ['outside-tools', { items: [{}, { addon: { stopped: 'paused' } }] }, '2 tools, 1 stopped'],
    ['webhooks', { items: [] }, 'None'],
    ['webhooks', { items: [{}] }, '1 webhook'],
    ['webhooks', { items: [{}, {}] }, '2 webhooks'],
  ])('%s of %j is "%s"', async (key, data, expected) => {
    answers(key, { ok: true, data });
    expect(await stateOf(key)).toBe(expected);
  });

  it.each<[string, string]>([
    ['connectors', 'not_found'],
    ['outside-tools', 'off'],
  ])('%s is "Off" where this install has none', async (key, kind) => {
    answers(key, { ok: false, kind });
    expect(await stateOf(key)).toBe('Off');
  });

  it.each(KEYS)('%s says nothing when it could not be read', async (key) => {
    answers(key, { ok: false, kind: 'unreadable' });
    expect(await stateOf(key)).toBeNull();
    readerOf(key).mockRejectedValue(new Error('down'));
    expect(await stateOf(key)).toBeNull();
  });

  it('reads only what was asked for, and nothing for a page without a state', () => {
    answers('mcp', { ok: false, kind: 'unreadable' });
    expect(Object.keys(rowStatesOf(['audit', 'mcp']))).toEqual(['mcp']);
    expect(fetchSetup).not.toHaveBeenCalled();
  });
});
