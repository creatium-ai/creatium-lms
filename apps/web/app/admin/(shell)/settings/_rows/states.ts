import 'server-only';
import { AI_PROVIDER_NAMES } from '@open-lms/contracts';
import { readAiCoachToEdit } from '../../../../_api/ai-coach';
import { fetchAiProviders } from '../../../../_api/ai-provider';
import { fetchBadges } from '../../../../_api/badges';
import { fetchPolicies } from '../../../../_api/company-policies';
import { fetchBackupSettings } from '../../../../_api/course-backups';
import { fetchConnectorApps } from '../../../../_api/connector-apps';
import { fetchCommunitySettings } from '../../../../_api/community';
import { fetchCreatium } from '../../../../_api/creatium';
import { fetchMeetingServer } from '../../../../_api/meeting-server';
import { fetchLtiTools } from '../../../../_api/lti-tools';
import { loadMailSettings } from '../../../../_api/mail';
import { fetchMcpSettings } from '../../../../_api/mcp-settings';
import { fetchMessageSettings } from '../../../../_api/messages';
import { fetchSetup } from '../../../../_api/setup';
import { fetchWebhooks } from '../../../../_api/webhooks';
import type { RowStates } from '../../../_ui/settings';

const NOT_SET_UP = 'Not set up';
const NONE = 'None';
const onOff = (isOn: boolean): string => (isOn ? 'On' : 'Off');

/** How a page's setting stands, in a word or two. Null when it could not be read. */
type Read = () => Promise<string | null>;

async function company(): Promise<string | null> {
  const setup = await fetchSetup();
  return setup.ok ? setup.data.name : null;
}

/** The sender address, or what keeps email from going out. */
async function email(): Promise<string | null> {
  const mail = await loadMailSettings();
  if (!mail.ok) {
    return null;
  }
  const { source, settings } = mail.data;
  if (source === 'server') {
    return 'Set on the server';
  }
  if (!settings) {
    return NOT_SET_UP;
  }
  return settings.passwordLost ? 'Needs its password again' : settings.fromAddress;
}

async function aiProvider(): Promise<string | null> {
  const answer = await fetchAiProviders();
  if (!answer.ok) {
    return null;
  }
  const { status, inUse } = answer.data;
  return status === 'ready' && inUse ? AI_PROVIDER_NAMES[inUse] : NOT_SET_UP;
}

async function aiCoach(): Promise<string | null> {
  const coach = await readAiCoachToEdit();
  return coach.ok ? onOff(coach.data.isOn) : null;
}

async function creatium(): Promise<string | null> {
  const answer = await fetchCreatium();
  if (!answer.ok) {
    return null;
  }
  const { status, key } = answer.data;
  return status === 'ready' && key && !key.unreadable ? 'Key saved' : NOT_SET_UP;
}

async function meetings(): Promise<string | null> {
  const answer = await fetchMeetingServer();
  if (!answer.ok) {
    return null;
  }
  const { status, server } = answer.data;
  return status === 'ready' && server && !server.unreadable ? 'Connected' : NOT_SET_UP;
}

async function connectors(): Promise<string | null> {
  const apps = await fetchConnectorApps();
  if (!apps.ok) {
    // The API has no such address while this install has connectors turned off.
    return apps.kind === 'not_found' ? onOff(false) : null;
  }
  const count = apps.data.items.filter(({ uses }) => uses !== null).length;
  return count === 0 ? NONE : `${count} connected`;
}

async function mcp(): Promise<string | null> {
  const settings = await fetchMcpSettings();
  return settings.ok ? onOff(settings.data.serverEnabled && settings.data.enabled) : null;
}

/** Reports wait for somebody, so they come before whether it is on. */
async function messages(): Promise<string | null> {
  const settings = await fetchMessageSettings();
  if (!settings.ok) {
    return null;
  }
  const { enabled, reports } = settings.data;
  return reports > 0 ? `${reports} reported` : onOff(enabled);
}

async function community(): Promise<string | null> {
  const settings = await fetchCommunitySettings();
  return settings.ok ? onOff(settings.data.enabled) : null;
}

async function outsideTools(): Promise<string | null> {
  const tools = await fetchLtiTools();
  if (!tools.ok) {
    return tools.kind === 'off' ? onOff(false) : null;
  }
  const { items } = tools.data;
  const count = items.length;
  const stopped = items.filter(({ addon }) => addon?.stopped).length;
  const text = `${count} ${count === 1 ? 'tool' : 'tools'}`;
  return count === 0 ? NONE : `${text}${stopped > 0 ? `, ${stopped} stopped` : ''}`;
}

async function webhooks(): Promise<string | null> {
  const answer = await fetchWebhooks();
  if (!answer.ok) {
    return null;
  }
  const count = answer.data.items.length;
  return count === 0 ? NONE : `${count} ${count === 1 ? 'webhook' : 'webhooks'}`;
}

async function policies(): Promise<string | null> {
  const answer = await fetchPolicies();
  if (!answer.ok) {
    return null;
  }
  const count = answer.data.items.filter(
    ({ version, stoppedAt }) => version > 0 && !stoppedAt,
  ).length;
  return count === 0 ? NONE : `${count} published`;
}

async function badges(): Promise<string | null> {
  const answer = await fetchBadges();
  if (!answer.ok) {
    return null;
  }
  const count = answer.data.items.length;
  return count === 0 ? NONE : `${count} ${count === 1 ? 'badge' : 'badges'}`;
}

const HOW_OFTEN = { off: 'Off', weekly: 'Weekly', monthly: 'Monthly' } as const;
async function courseFiles(): Promise<string | null> {
  const answer = await fetchBackupSettings();
  return answer.ok ? HOW_OFTEN[answer.data.every ?? 'off'] : null;
}

/** By the page's key in the menu. A page without a line here is a row without a value. */
const READS: Readonly<Partial<Record<string, Read>>> = {
  general: company,
  policies,
  badges,
  messages,
  community,
  email,
  'course-files': courseFiles,
  ai: aiProvider,
  'ai-coach': aiCoach,
  creatium,
  connectors,
  mcp,
  meetings,
  'outside-tools': outsideTools,
  webhooks,
};

/** Starts reading how each of these pages stands. Nothing waits for it: a slow one holds up no row. */
export function rowStatesOf(keys: readonly string[]): RowStates {
  return Object.fromEntries(
    keys.flatMap((key) => {
      const read = READS[key];
      return read ? [[key, read().catch(() => null)]] : [];
    }),
  );
}
