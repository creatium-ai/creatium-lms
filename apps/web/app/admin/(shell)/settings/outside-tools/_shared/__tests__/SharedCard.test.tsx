import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { findCoursesAction } from '../../../../courses/_actions/actions';
import { connectOtherLmsAction, endSharingAction, shareCourseAction } from '../actions';
import { SharedCard } from '../SharedCard';
import { aShared, COURSE_ID, OTHER_LMS, SHARED_ID } from '../../../../../../../test/lti-shared';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../actions', () => ({
  connectOtherLmsAction: vi.fn(),
  endSharingAction: vi.fn(),
  shareCourseAction: vi.fn(),
}));
vi.mock('../../../../courses/_actions/actions', () => ({ findCoursesAction: vi.fn() }));

const actor = userEvent.setup();
const show = (...items: ReturnType<typeof aShared>[]) =>
  renderInTheme(<SharedCard view={{ kind: 'list', items }} path="/admin/settings/outside-tools" />);
const dialog = () => within(screen.getByRole('dialog'));
const field = (name: RegExp) => dialog().getByRole<HTMLInputElement>('textbox', { name });
const press = (name: string) => actor.click(dialog().getByRole('button', { name }));
async function choose(item: string): Promise<void> {
  await actor.click(
    screen.getByRole('button', { name: 'Actions for Safety basics, Partner campus' }),
  );
  await actor.click(screen.getByRole('menuitem', { name: item }));
}
async function pick(published: boolean): Promise<void> {
  const items = [{ id: COURSE_ID, title: 'Safety basics', published }];
  vi.mocked(findCoursesAction).mockResolvedValue({ kind: 'found', items, next: null });
  await actor.click(dialog().getByRole('button', { name: /Course/ }));
  await actor.click(await screen.findByRole('option', { name: /^Safety basics/ }));
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  [connectOtherLmsAction, endSharingAction, shareCourseAction].forEach((action) =>
    vi.mocked(action).mockReset(),
  );
});
afterEach(cleanup);

it('says which courses are not ready yet, and which send scores', () => {
  show(
    aShared(),
    aShared({ id: COURSE_ID, name: 'Second campus', otherLms: OTHER_LMS, sendScores: true }),
  );
  const [first, second] = screen.getAllByRole('listitem');
  expect(first?.textContent).toContain('Not ready. Set up the other LMS.');
  expect(second?.textContent).toContain('Ready. Sends scores back');
});

it('shares a published course and then shows our addresses', async () => {
  vi.mocked(shareCourseAction).mockResolvedValue({ kind: 'saved', shared: aShared() });
  show();
  await actor.click(screen.getByRole('button', { name: 'Share a course' }));
  await press('Share course');
  expect(dialog().getByRole('alert').textContent).toContain('Enter the name of the other LMS.');
  await actor.type(field(/Name of the other LMS/), 'Partner campus');
  await press('Share course');
  expect(dialog().getByRole('alert').textContent).toContain('Choose a course.');
  await pick(true);
  await press('Share course');
  expect(shareCourseAction).toHaveBeenCalledExactlyOnceWith({
    name: 'Partner campus',
    courseId: COURSE_ID,
    addKey: expect.any(String),
  });
  expect(screen.getByRole('dialog').textContent).toContain(aShared().ours.launchUrl);
});

it('does not share a draft', async () => {
  show();
  await actor.click(screen.getByRole('button', { name: 'Share a course' }));
  await actor.type(field(/Name of the other LMS/), 'Partner campus');
  await pick(false);
  await press('Share course');
  expect(dialog().getByRole('alert').textContent).toContain('This course is a draft.');
  expect(shareCourseAction).not.toHaveBeenCalled();
});

it('saves the other LMS, with scores off until somebody ticks them', async () => {
  vi.mocked(connectOtherLmsAction).mockResolvedValue({ kind: 'saved', shared: aShared() });
  show(aShared());
  await choose('Set up');
  const scores = dialog().getByRole<HTMLInputElement>('checkbox', { name: /Send scores back/ });
  expect(scores.checked).toBe(false);
  await actor.type(field(/^Issuer/), OTHER_LMS.issuer);
  await actor.type(field(/^Client ID/), OTHER_LMS.clientId);
  await actor.type(field(/^Deployment ID/), OTHER_LMS.deploymentId);
  await actor.type(field(/^Sign-in address/), OTHER_LMS.authenticationUrl);
  await actor.type(field(/^Token address/), OTHER_LMS.tokenUrl);
  await actor.type(field(/^Key address/), OTHER_LMS.jwksUrl);
  await press('Save');
  const was = aShared().updatedAt;
  expect(connectOtherLmsAction).toHaveBeenCalledExactlyOnceWith(SHARED_ID, {
    otherLms: OTHER_LMS,
    sendScores: false,
    was,
  });
});

it('keeps what was typed when somebody else was first', async () => {
  const moved = { kind: 'refused', reason: 'moved', requestId: null } as const;
  vi.mocked(connectOtherLmsAction).mockResolvedValue(moved);
  show(aShared({ otherLms: OTHER_LMS }));
  await choose('Set up');
  await actor.type(field(/^Client ID/), '-2');
  await press('Save');
  expect(dialog().getByRole('alert').textContent).toContain('Someone else changed this');
  expect(field(/^Client ID/).value).toBe('open-lms-2');
});

it('ends the sharing only after a question', async () => {
  vi.mocked(endSharingAction).mockResolvedValue({ kind: 'removed' });
  show(aShared());
  await choose('Remove');
  expect(endSharingAction).not.toHaveBeenCalled();
  const question = within(screen.getByRole('alertdialog'));
  await actor.click(question.getByRole('button', { name: 'Stop sharing' }));
  expect(endSharingAction).toHaveBeenCalledExactlyOnceWith(SHARED_ID);
});
