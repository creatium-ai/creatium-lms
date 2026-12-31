import { cleanup, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { AdminTheme } from '../../../../_look/AdminTheme';
import { jobPage, saveTargets } from '../../_actions/jobs';
import { JobScreen } from '../JobScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/jobs', () => ({ jobPage: vi.fn(), saveTargets: vi.fn() }));
afterEach(() => {
  cleanup();
  resetNavigation();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
const target = { skillId: crypto.randomUUID(), targetLevel: 3 };
const people = Array.from({ length: 5 }, (_, n) => ({
  name: 'Person ' + n,
  id: crypto.randomUUID(),
}));
const job = {
  id: crypto.randomUUID(),
  name: 'Writer',
  manual: false,
  people,
  peopleCount: 5,
  nextCursor: null,
  nextTargetCursor: null,
  targets: [{ ...target, name: 'Editing' }],
};
const button = (name: string) => screen.queryByRole('button', { name });
const save = () => button('Save changes');
it('lets a keyboard user change a synced target and undo it, with no rename or add person', async () => {
  const user = userEvent.setup();
  renderInTheme(<JobScreen initial={job} />);
  expect(button('Add')).toBeNull();
  expect(button('Rename')).toBeNull();
  expect(save()).toBeNull();
  const group = screen.getByRole('radiogroup', { name: 'Editing' });
  expect(
    group.compareDocumentPosition(screen.getByText('5 people')) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.queryByText('Person 4')).toBeNull();
  await user.click(button('Show more')!);
  expect(screen.getByText('Person 4')).toBeTruthy();
  screen.getByRole('radio', { name: 'Editing, level 3' }).focus();
  await user.keyboard('{ArrowRight}');
  expect(screen.getByRole('radio', { checked: true }).getAttribute('value')).toBe('4');
  expect(save()).toBeTruthy();
  await user.keyboard('{ArrowLeft}');
  expect(save()).toBeNull();
  vi.mocked(saveTargets).mockResolvedValue({
    ok: false,
    kind: 'conflict',
    paths: ['body.expected'],
  });
  await user.click(button('Remove Editing')!);
  expect(screen.getByText('None yet')).toBeTruthy();
  await user.click(save()!);
  expect(saveTargets).toHaveBeenCalledWith(job.id, { expected: [target], targets: [] });
  expect((await screen.findByRole('alert')).textContent).toContain('Reload');
  expect(save()).toBeTruthy();
});
it('moves focus to the next removal, then the previous one, then Add skill', async () => {
  const user = userEvent.setup();
  const targets = ['Editing', 'Writing', 'Speaking'].map((name) => ({
    name,
    skillId: crypto.randomUUID(),
    targetLevel: 3,
  }));
  renderInTheme(<JobScreen initial={{ ...job, targets }} />);
  button('Remove Writing')!.focus();
  for (const name of ['Remove Speaking', 'Remove Editing', 'Add skill']) {
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(button(name));
  }
});

it('adds a skill, saves once and hides save', async () => {
  const user = userEvent.setup();
  const skill = { id: crypto.randomUUID(), name: 'Speaking' };
  vi.stubGlobal('fetch', async () =>
    Response.json({ ok: true, data: { items: [skill], nextCursor: null } }),
  );
  vi.mocked(saveTargets).mockResolvedValue({ ok: true, data: { saved: true } });
  renderInTheme(<JobScreen initial={{ ...job, manual: true, targets: [] }} />);
  expect(button('Add')).toBeTruthy();
  await user.click(button('Add skill')!);
  await user.click(screen.getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: 'Speaking' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' }));
  await user.click(screen.getByRole('radio', { name: 'Speaking, level 5' }));
  await user.click(save()!);
  expect(saveTargets).toHaveBeenCalledWith(job.id, {
    expected: [],
    targets: [{ skillId: skill.id, targetLevel: 5 }],
  });
  expect(save()).toBeNull();
});

it('marks a synced heading and keeps room above the first person', () => {
  renderInTheme(<JobScreen initial={job} />);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Synced');
  const heading = screen.getByText('5 people').parentElement!;
  expect(getComputedStyle(heading).minHeight).toBe('44px');
});

it('uses the action color and aligns skill controls with a full touch target', () => {
  renderInTheme(
    <AdminTheme look={null}>
      <JobScreen initial={job} />
    </AdminTheme>,
  );
  const filled = screen.getByRole('radio', { checked: true }).parentElement!;
  expect(getComputedStyle(filled).backgroundColor).toBe('rgb(16, 81, 90)');
  expect(getComputedStyle(button('Add skill')!).marginInlineEnd).toBe('-11px');
  const remove = button('Remove Editing')!;
  expect(getComputedStyle(remove)).toMatchObject({
    minWidth: '44px',
    minHeight: '44px',
    justifySelf: 'end',
    marginInlineEnd: '-14px',
  });
  expect(remove.querySelector('svg')?.getAttribute('width')).toBe('16');
});

it('offers a retry for a conflict without a sync reason', async () => {
  const user = userEvent.setup();
  vi.mocked(saveTargets).mockResolvedValue({ ok: false, kind: 'conflict' });
  renderInTheme(<JobScreen initial={job} />);
  await user.click(button('Remove Editing')!);
  await user.click(save()!);
  expect(screen.getByRole('alert').textContent).toContain('Try again');
});

it('gives Add skill a phone height of at least 44px', () => {
  renderInTheme(<JobScreen initial={job} />);
  const add = button('Add skill')!;
  const rules = Array.from(document.styleSheets)
    .flatMap((sheet) => Array.from(sheet.cssRules))
    .filter(
      (rule): rule is CSSMediaRule =>
        rule instanceof CSSMediaRule && rule.conditionText.includes('max-width'),
    )
    .flatMap((rule) => Array.from(rule.cssRules));
  expect(
    rules.some(
      (rule) =>
        rule instanceof CSSStyleRule &&
        add.matches(rule.selectorText) &&
        parseFloat(rule.style.height) >= 44,
    ),
  ).toBe(true);
});

it('replays repeated targets once and keeps the fresh list read only', async () => {
  const user = userEvent.setup();
  const first = { ...target, skillId: crypto.randomUUID(), name: 'Writing' };
  const last = { ...target, skillId: crypto.randomUUID(), name: 'Speaking' };
  vi.mocked(jobPage)
    .mockResolvedValueOnce({ ok: true, data: job })
    .mockResolvedValueOnce({
      ok: true,
      data: { ...job, targets: [first], nextTargetCursor: 'fresh' },
    })
    .mockResolvedValueOnce({ ok: true, data: { ...job, targets: [first, last] } });
  renderInTheme(<JobScreen initial={{ ...job, nextTargetCursor: 'next' }} />);
  await user.click(button('Show more skills')!);
  expect(jobPage).toHaveBeenCalledTimes(3);
  expect(jobPage).toHaveBeenLastCalledWith(job.id, { targetCursor: 'fresh' });
  expect(screen.queryByText('Editing')).toBeNull();
  expect(screen.getByText('Writing')).toBeTruthy();
  expect(screen.getByText('Speaking')).toBeTruthy();
  expect(button('Remove Speaking')?.hasAttribute('disabled')).toBe(true);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('pages oversized targets without offering a partial save or blocking title and people changes', async () => {
  const user = userEvent.setup();
  const initial = { ...job, manual: true, nextTargetCursor: 'after-targets' };
  const last = { skillId: crypto.randomUUID(), name: 'Last skill', targetLevel: 4 };
  vi.mocked(jobPage).mockResolvedValue({ ok: true, data: { ...job, targets: [last] } });
  renderInTheme(<JobScreen initial={initial} />);
  expect(button('Rename')?.hasAttribute('disabled')).toBe(false);
  expect(button('Add')?.hasAttribute('disabled')).toBe(false);
  expect(screen.getByText('With more than 100 skills, this list is read-only.')).toBeTruthy();
  expect(button('Add skill')?.hasAttribute('disabled')).toBe(true);
  await user.click(button('Show more skills')!);
  expect(jobPage).toHaveBeenCalledWith(job.id, { targetCursor: 'after-targets' });
  expect(document.activeElement).toBe(screen.getByText('Last skill').parentElement);
  expect(screen.getByText('Editing')).toBeTruthy();
  expect(button('Show more skills')).toBeNull();
  expect(button('Remove Editing')?.hasAttribute('disabled')).toBe(true);
  await user.click(screen.getByRole('radio', { name: 'Last skill, level 5' }));
  expect(save()).toBeNull();
  expect(saveTargets).not.toHaveBeenCalled();
});

describe('leaving with skills that are not saved', () => {
  const level = (n: number) => screen.getByRole('radio', { name: `Editing, level ${n}` });
  const question = () => screen.queryByRole('alertdialog');
  const answer = (name: string) => within(question()!).getByRole('button', { name });

  /** Clicks the way back, and says whether the page held it back. */
  const goBack = async (user: UserEvent) => {
    const link = screen.getByRole('link', { name: 'Job titles' });
    let held = true;
    const seen = (event: Event) => {
      held = false;
      event.preventDefault();
    };
    link.addEventListener('click', seen);
    await user.click(link);
    link.removeEventListener('click', seen);
    return held;
  };

  it('asks first, keeps the change for who stays and goes on for who leaves', async () => {
    const user = userEvent.setup();
    renderInTheme(<JobScreen initial={job} />);
    await user.click(level(5));
    expect(await goBack(user)).toBe(true);
    expect(question()?.textContent).toContain('not saved yet, and it will be lost');
    await user.click(answer('Stay here'));
    expect(navigation.push).not.toHaveBeenCalled();
    expect(level(5)).toHaveProperty('checked', true);
    await goBack(user);
    await user.click(answer('Leave'));
    expect(navigation.push).toHaveBeenCalledWith('/admin/organisation/job-titles');
  });

  it('lets go at once without a change, after an undone one and after a save', async () => {
    const user = userEvent.setup();
    vi.mocked(saveTargets).mockResolvedValue({ ok: true, data: { saved: true } });
    renderInTheme(<JobScreen initial={job} />);
    expect(await goBack(user)).toBe(false);
    await user.click(level(5));
    await user.click(level(3));
    expect(await goBack(user)).toBe(false);
    await user.click(level(5));
    await user.click(save()!);
    expect(await goBack(user)).toBe(false);
    expect(question()).toBeNull();
  });

  it('asks in other words while the change is being saved', async () => {
    const user = userEvent.setup();
    vi.mocked(saveTargets).mockReturnValue(new Promise(() => undefined));
    renderInTheme(<JobScreen initial={job} />);
    await user.click(level(5));
    await user.click(save()!);
    expect(await goBack(user)).toBe(true);
    expect(question()?.textContent).toContain('Leave while it is being saved?');
  });
});
