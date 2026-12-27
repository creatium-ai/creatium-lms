import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { Renaming } from '../Renaming';
import { useRenaming } from '../useRenaming';

const { inUse, rename, redraw } = vi.hoisted(() => ({
  inUse: vi.fn(),
  rename: vi.fn(),
  redraw: vi.fn(),
}));
vi.mock('../actions', () => ({
  categoriesInUseAction: inUse,
  renameCategoryAction: rename,
  redrawCategoriesAction: redraw,
}));

const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

function List() {
  const renaming = useRenaming();
  return (
    <>
      <button onClick={() => renaming.ask('Safety first')}>Open</button>
      <Renaming renaming={renaming} />
    </>
  );
}

const named = (...names: string[]) => names.map((name) => ({ name, count: 1 }));
const dialog = () => within(screen.getByRole('dialog'));
const press = (button: string) => userEvent.click(dialog().getByRole('button', { name: button }));
async function open(to: string): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: 'Open' }));
  const field = dialog().getByRole('textbox', { name: 'Name' });
  await userEvent.clear(field);
  await userEvent.type(field, to);
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.resetAllMocks();
  inUse.mockResolvedValue(named('Safety first'));
  rename.mockResolvedValue({ kind: 'gone' });
  redraw.mockResolvedValue(undefined);
});
afterEach(cleanup);

/** The first press gets no answer; by the second the categories are `now`. */
async function pressAgain(now: ReturnType<typeof named> | null, to = 'Safety'): Promise<void> {
  rename.mockRejectedValueOnce(new Error('lost'));
  renderInTheme(<List />);
  await open(to);
  await press('Rename');
  await dialog().findByText(/could not be reached/);
  inUse.mockResolvedValue(now);
  await press('Rename');
}

describe('a rename pressed again after its answer was lost', () => {
  it('ends as done where the new name is there now', async () => {
    await pressAgain(named('Safety'));
    expect(await screen.findByText('Safety first is now Safety.')).toBeTruthy();
    expect(screen.queryByText(/Someone/)).toBeNull();
  });

  it('ends as done also when the dialog was closed in between', async () => {
    rename.mockRejectedValueOnce(new Error('lost'));
    renderInTheme(<List />);
    await open('Safety');
    await press('Rename');
    await dialog().findByText(/could not be reached/);
    await press('Cancel');
    inUse.mockResolvedValue(named('Safety'));
    await open('Safety');
    await press('Rename');
    expect(await screen.findByText('Safety first is now Safety.')).toBeTruthy();
  });

  it('has the list drawn anew at once, so that Back shows no old name', async () => {
    rename.mockRejectedValueOnce(new Error('lost'));
    renderInTheme(<List />);
    await open('Safety');
    expect(redraw).not.toHaveBeenCalled();
    await press('Rename');
    await dialog().findByText(/could not be reached/);
    expect(redraw).toHaveBeenCalledTimes(1);
  });

  it('has it drawn anew on leaving, where that got no answer either', async () => {
    rename.mockRejectedValueOnce(new Error('lost'));
    redraw.mockRejectedValueOnce(new Error('lost'));
    renderInTheme(<List />);
    await open('Safety');
    await press('Rename');
    await dialog().findByText(/could not be reached/);
    expect(router.refresh).not.toHaveBeenCalled();
    cleanup();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  /** Two presses for two names without an answer. By the third the category is gone. */
  async function loseBoth(before: string[], [first, second]: [string, string][], now: string[]) {
    rename.mockRejectedValueOnce(new Error('lost')).mockRejectedValueOnce(new Error('lost'));
    inUse.mockResolvedValue(named(...before, 'Safety first'));
    renderInTheme(<List />);
    for (const [to, button] of [first, second] as [string, string][]) {
      await open(to);
      await press(button);
      await dialog().findByText(/could not be reached/);
      await press('Cancel');
    }
    inUse.mockResolvedValue(named(...now));
    await open('Anything');
    await press('Rename');
  }

  // Either may be the one that was saved: a colleague can have made Health meanwhile.
  it.each<[string, [string, string][]]>([
    [
      'a merge and then a rename',
      [
        ['Sales', 'Merge'],
        ['Health', 'Rename'],
      ],
    ],
    [
      'a rename and then a merge',
      [
        ['Health', 'Rename'],
        ['Sales', 'Merge'],
      ],
    ],
  ])('claims neither when both names of %s are there', async (_, tries) => {
    await loseBoth(['Sales'], tries, ['Sales', 'Health']);
    expect(
      await screen.findByText(
        /^No course is in Safety first any more\. (Sales and Health|Health and Sales) are there: look in them for the courses\.$/,
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/is now/)).toBeNull();
  });

  it('says which one it is when only one of two new names is there', async () => {
    await loseBoth(
      [],
      [
        ['Health', 'Rename'],
        ['Safety', 'Rename'],
      ],
      ['Safety'],
    );
    expect(await screen.findByText('Safety first is now Safety.')).toBeTruthy();
  });

  it('claims no merge it cannot see', async () => {
    inUse.mockResolvedValue(named('Safety', 'Safety first'));
    rename.mockRejectedValueOnce(new Error('lost'));
    renderInTheme(<List />);
    await open('Safety');
    await press('Merge');
    await dialog().findByText(/could not be reached/);
    inUse.mockResolvedValue(named('Safety'));
    await press('Merge');
    expect(
      await screen.findByText(/No course is in Safety first any more, and Safety is there/),
    ).toBeTruthy();
    expect(screen.queryByText(/Someone/)).toBeNull();
  });

  it('says it is not known where the categories cannot be read', async () => {
    await pressAgain(null);
    expect(await screen.findByText(/whether Safety first was renamed is not known/)).toBeTruthy();
  });

  it('still says so when somebody else gave it another name in between', async () => {
    await pressAgain(named('Health'));
    expect(await screen.findByText(/Someone may have renamed it/)).toBeTruthy();
  });
});

it('says so of a rename somebody else made, when no answer was lost', async () => {
  renderInTheme(<List />);
  await open('Safety');
  await press('Rename');
  expect(await screen.findByText(/Someone may have renamed it/)).toBeTruthy();
});
