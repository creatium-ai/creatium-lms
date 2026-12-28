import type { AiProviderSettings, MailSettings, Setup } from '@open-lms/contracts';
import { vi } from 'vitest';
import type { BrandView } from '../../../_api/brand';
import { useGoogleLink } from '../../../_google/use-google-link';
import { useBrand } from '../brand/_screen/use-brand';
import { useChange as useAccountChange } from '../settings/account/use-change';
import { useAiCoach } from '../settings/ai-coach/_screen/use-ai-coach';
import { useProviderForm } from '../settings/ai/_provider/useProviderForm';
import { useChange as useConnectorChange } from '../settings/connectors/_screen/useChange';
import { usePageMailForm } from '../settings/email/_screen/usePageMailForm';
import { useName } from '../settings/general/use-name';
import { usePreferences } from '../settings/mcp/preferences';
import { useChanges as useSignInChanges } from '../settings/sign-in/_screen/useChanges';

const { answer, because, describeBackAfterNoAnswer, router, screenOf } = await vi.hoisted(
  () => import('../../../../test/left-after-no-answer'),
);
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../setup/actions', () => ({ saveSetup: answer }));
vi.mock('../../../_google/actions', () => ({ disconnectGoogleAction: answer }));
vi.mock('../brand/_screen/actions', () => ({
  changeLookAction: answer,
  changePictureAction: answer,
  changeThemeAction: answer,
}));
vi.mock('../settings/ai-coach/_screen/actions', () => ({
  changeCoachAction: answer,
  changeCoachPictureAction: answer,
}));
vi.mock('../settings/ai/_provider/actions', () => ({ aiProviderAction: answer }));
vi.mock('../settings/email/_screen/actions', () => ({ mailAction: answer }));
vi.mock('../settings/mcp/actions', () => ({ saveMcp: answer }));

const SETUP = { name: 'Example', version: 'v1' } as unknown as Setup;
const BRAND: BrandView = {
  ...{ name: null, look: null, theme: null },
  ...{ logo: null, background: null, signIn: null, adminHome: null, icon: null },
};
const AI: AiProviderSettings = { status: 'none', inUse: null, providers: [] } as never;
const MAIL: MailSettings = {
  source: 'saved',
  settings: {
    ...{ host: 'smtp.example.org', port: 465, secure: true, hasPassword: true },
    ...{ username: 'a@example.org', fromAddress: 'a@example.org', fromName: 'Courses' },
  },
};
const COACH = { isOn: false, name: null, url: null, picture: null, version: null };
const MCP = {
  ...{ serverEnabled: true, url: null, version: 1 },
  ...{ enabled: true, chatgpt: true, claude: true },
};

describeBackAfterNoAnswer([
  screenOf(
    'the link with Google',
    () => useGoogleLink(),
    (now) => now.leave(),
    { refused: { kind: 'failed' } },
  ),
  screenOf(
    "the company's name",
    () => useName('o1', SETUP),
    (now) => now.save(),
  ),
  screenOf(
    'how the person signs in',
    () => useAccountChange(true, vi.fn()),
    (now) => now.send(answer as Parameters<typeof now.send>[0]),
    { refused: { kind: 'not_allowed' } },
  ),
  screenOf(
    'the AI provider',
    () => useProviderForm(AI),
    (now) => now.run('save'),
  ),
  screenOf(
    'the AI coach',
    () => useAiCoach(COACH),
    (now) => now.save(),
    { first: (now) => now.set({ isOn: true }) },
  ),
  screenOf(
    'the account that sends email',
    () => usePageMailForm(MAIL),
    (now) => now.run('remove'),
  ),
  screenOf(
    'the brand',
    () => useBrand(BRAND, 'paper'),
    (now) => now.publish(),
    { first: (now) => now.setColor('#123456') },
  ),
  screenOf(
    'turning a connector off',
    () => useConnectorChange(vi.fn()),
    (now) => now.run(answer as Parameters<typeof now.run>[0]),
  ),
  // Outside tools send their changes through this one too.
  screenOf(
    'the settings of sign-in',
    () => useSignInChanges(),
    (now) => now.run(answer as () => Promise<{ kind: string }>),
    { unsure: because('unreachable'), refused: because('name_taken') },
  ),
  screenOf(
    'which assistants may connect',
    () => usePreferences(MCP),
    (now) => now.confirm(),
    { unsure: { kind: 'failed' }, first: (now) => now.setAsked('chatgpt') },
  ),
]);
