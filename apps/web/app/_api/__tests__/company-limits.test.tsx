import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../test/me';
import { request, resetRequest } from '../../../test/next-headers';
import { resetNavigation } from '../../../test/next-navigation';
import { aPerson, PERSON_ID } from '../../../test/people';
import { renderInTheme } from '../../../test/render';
import { ACCESS_TOKEN_COOKIE } from '../../_auth/session';
import { changePicture } from '../../admin/(shell)/brand/_screen/change';
import { addPerson, changePerson } from '../../admin/(shell)/people/_actions/change';
import { invitePeople } from '../../admin/(shell)/people/_actions/invites';
import { AddPerson } from '../../admin/(shell)/people/_add/AddPerson';
import * as C from '../../admin/(shell)/people/_copy/invites';
import { InviteButton } from '../../admin/(shell)/people/_invite/InviteDialog';
import { PersonScreen } from '../../admin/(shell)/people/_person/PersonScreen';
import { changeCoachPicture } from '../../admin/(shell)/settings/ai-coach/_screen/change';
import { adminRoute } from '../../admin-api/admin-route';
import { completeVideoUpload } from '../video-uploads';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);

const email = 'lee@example.org';
const displayName = 'Lee';
const picture = { contentType: 'image/webp', data: 'UklGRg==' };

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  resetRequest();
  resetNavigation();
  request.cookies[ACCESS_TOKEN_COOKIE] = 'acme';
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    const storage = url.includes('/admin/') || url.includes('/video-uploads/');
    if (new Headers(options.headers).get('authorization') === 'Bearer acme') {
      const code = storage ? 'company_storage_limit' : 'company_people_limit';
      return Response.json(
        { error: { code, limit: 37, message: 'untrusted words' } },
        { status: 409 },
      );
    }
    if (url.endsWith('/invites')) {
      return Response.json({
        results: [{ email, outcome: 'invited', mail: 'sent', personId: PERSON_ID }],
      });
    }
    if (storage) {
      return Response.json({
        name: null,
        url: null,
        isOn: false,
        remembers: true,
        picture: null,
        look: null,
        background: null,
        signIn: null,
        icon: null,
        adminHome: null,
        theme: null,
        logo: null,
      });
    }
    return Response.json(aPerson({ displayName, email }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function expectLimit() {
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toMatch(/37.*ask the person who runs/i);
  expect(alert.textContent).not.toContain('untrusted words');
  request.cookies[ACCESS_TOKEN_COOKIE] = 'birch';
}

it('explains the people limit in the add form and still adds to the other company', async () => {
  renderInTheme(<AddPerson />);
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: displayName } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  await userEvent.click(screen.getByRole('button', { name: 'Add person' }));
  await expectLimit();
  expect(await addPerson({ displayName, email })).toEqual({ kind: 'added', id: PERSON_ID });
});

it('explains the limit on reactivation and lets the other company reactivate', async () => {
  const person = aPerson({ status: 'deactivated' });
  renderInTheme(
    <PersonScreen view={{ kind: 'person', person }} viewer={personWith('admin')} added={false} />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Reactivate' }));
  await userEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reactivate' }),
  );
  await expectLimit();
  expect(await changePerson(PERSON_ID, { kind: 'reactivate' })).toMatchObject({ kind: 'done' });
});

it('shows the limit in the invite dialog and still invites to the other company', async () => {
  renderInTheme(<InviteButton setup={{ roles: [], teams: 'none', mailReady: true }} />);
  await userEvent.click(screen.getByRole('button', { name: C.INVITE_PEOPLE }));
  fireEvent.change(screen.getByRole('textbox', { name: C.EMAILS_LABEL }), {
    target: { value: email },
  });
  await userEvent.click(screen.getByRole('button', { name: C.SEND }));
  await expectLimit();
  expect(await invitePeople({ emails: [email], role: null, unitId: null })).toMatchObject({
    kind: 'sent',
  });
});

it.each([
  ['logo', () => changePicture('logo', picture)],
  ['background', () => changePicture('background', picture)],
  ['coach', () => changeCoachPicture(picture)],
] as const)('explains a refused %s and lets the other company save', async (_name, save) => {
  expect(await save()).toMatchObject({
    kind: 'company_limit',
    message: expect.stringMatching(/37 MB.*ask the person who runs/i),
  });
  request.cookies[ACCESS_TOKEN_COOKIE] = 'birch';
  expect(await save()).toMatchObject({ kind: 'done' });
});

it('passes only the limit, code and reference through the upload route', async () => {
  const route = adminRoute(() => completeVideoUpload(PERSON_ID));
  const result = await route(new Request('https://lms.example.org/admin-api/video-uploads'), {
    params: Promise.resolve({}),
  });
  expect(result.status).toBe(409);
  expect(await result.json()).toEqual({
    error: { code: 'company_storage_limit', limit: 37, requestId: null },
  });
});
