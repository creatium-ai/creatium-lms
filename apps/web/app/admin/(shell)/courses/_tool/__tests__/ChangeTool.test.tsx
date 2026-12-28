import { chooseCourseAction, openMore } from '../../_course/__tests__/course-menu';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, aToolCourse, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { changeToolAction } from '../../_actions/actions';
import { abilitiesOf } from '../../_course/abilities';
import { CourseScreen, type CourseScreenProps } from '../../_course/CourseScreen';
import { OFF } from '../../../settings/outside-tools/_copy/screen';

const reveal = vi.fn();
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../../_actions/actions', () => ({ changeToolAction: vi.fn() }));

const OLD = { id: '44444444-4444-4444-8444-444444444401', name: 'Practice coach' };
const NEW = { id: '44444444-4444-4444-8444-444444444402', name: 'Quiz tool' };
const URL_NOW = 'https://tool.example.org/launch';

function show(changes: Partial<CourseScreenProps> = {}, course = aToolCourse()): void {
  renderInTheme(
    <CourseScreen
      view={{ kind: 'course', course }}
      assigned={null}
      learners={null}
      abilities={abilitiesOf(['courses.manage'])}
      mark={null}
      tools={{ kind: 'list', tools: [OLD, NEW] }}
      {...changes}
    />,
  );
  fireEvent.click(screen.getByRole('tab', { name: /^Details/ }));
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const linkField = () => screen.getByRole<HTMLInputElement>('textbox', { name: /^Link for/ });
const choose = (name: string) => {
  fireEvent.click(screen.getByRole('combobox', { name: 'Outside tool' }));
  fireEvent.click(screen.getByRole('option', { name }));
};
const question = () => screen.findByRole('alertdialog');

beforeEach(() => {
  vi.mocked(changeToolAction).mockReset().mockResolvedValue({ kind: 'saved' });
  router.refresh.mockReset();
  Element.prototype.scrollIntoView = reveal.mockReset();
});
afterEach(cleanup);

describe('the way to another tool', () => {
  it('is there for a course that opens one, and for no other', () => {
    show({ tools: undefined }, aCourse());
    expect(openMore().queryByRole('menuitem', { name: 'Change tool' })).toBeNull();
    cleanup();
    show();
    chooseCourseAction('Change tool');
    expect(screen.getByRole('combobox').textContent).toContain(OLD.name);
    expect(linkField().value).toBe(URL_NOW);
  });

  it('says when the tools could not be read, and offers nothing to save', () => {
    show({ tools: { kind: 'problem', problem: { kind: 'unavailable', reason: 'network' } } });
    chooseCourseAction('Change tool');
    expect(screen.getByRole('dialog').textContent).toContain('could not be loaded');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('says that tools are off, offers nothing to save, and still names the tool', () => {
    show({ tools: { kind: 'list', tools: [OLD, NEW], isOff: true } });
    expect(screen.getByText(OLD.name)).toBeTruthy();
    chooseCourseAction('Change tool');
    expect(screen.getByRole('dialog').textContent).toContain(OFF.title);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});

describe('the tool a course opens', () => {
  const details = () => within(screen.getByRole('group', { name: 'Course details' }));
  const opens = () => details().queryByText('Outside tool', { selector: 'dt' })?.nextSibling;

  it('is named in the details', () => {
    show();
    expect(opens()?.textContent).toBe(OLD.name);
  });

  it.each([
    ['the tools could not be read', { kind: 'problem', problem: { kind: 'unavailable' } }],
    ['the tool is not in the list', { kind: 'list', tools: [NEW] }],
  ])('is left out when %s', (_when, tools) => {
    show({ tools: tools as CourseScreenProps['tools'] });
    expect(opens()).toBeUndefined();
  });

  it('is not spoken of for a course that opens something else', () => {
    show({ tools: undefined }, aCourse());
    expect(opens()).toBeUndefined();
  });
});

describe('another tool', () => {
  it.each([
    ['somebody is enrolled', { counts: { learners: 3, completed: 1 } }],
    ['the number comes later', { learnerCount: Promise.resolve(3) }],
    ['the viewer may not know who is', {}],
  ])('is asked about first when %s', async (_when, numbers) => {
    show(numbers);
    chooseCourseAction('Change tool');
    choose(NEW.name);
    press('Save');
    const asked = within(await question());
    expect(asked.getByText(/Scores from the old tool will no longer be shown/)).toBeTruthy();
    expect(asked.getByText(/Completed courses stay completed/)).toBeTruthy();
    expect(changeToolAction).not.toHaveBeenCalled();
    fireEvent.click(asked.getByRole('button', { name: 'Change tool' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(changeToolAction).toHaveBeenCalledWith(COURSE_ID, { toolId: NEW.id, url: '' });
    expect(screen.getByText('The course now opens what you chose.')).toBeTruthy();
  });

  it('is kept as chosen after going back from the question', async () => {
    show();
    chooseCourseAction('Change tool');
    choose(NEW.name);
    press('Save');
    fireEvent.click(within(await question()).getByRole('button', { name: 'Cancel' }));
    expect((await screen.findByRole('combobox')).textContent).toContain(NEW.name);
    expect(changeToolAction).not.toHaveBeenCalled();
  });

  it('is saved at once when nobody is enrolled', async () => {
    show({ counts: { learners: 0, completed: 0 } });
    chooseCourseAction('Change tool');
    choose(NEW.name);
    press('Save');
    await waitFor(() => expect(changeToolAction).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('starts at its own link, and the old one gets its link back', () => {
    show();
    chooseCourseAction('Change tool');
    choose(NEW.name);
    expect(linkField().value).toBe('');
    choose(OLD.name);
    expect(linkField().value).toBe(URL_NOW);
  });
});

describe('the word that it was changed', () => {
  it('is brought into view, each time', async () => {
    show({ counts: { learners: 0, completed: 0 } });
    expect(reveal).not.toHaveBeenCalled();
    for (const times of [1, 2]) {
      chooseCourseAction('Change tool');
      choose(NEW.name);
      press('Save');
      await waitFor(() => expect(reveal).toHaveBeenCalledTimes(times));
      const said = screen.getByText('The course now opens what you chose.');
      expect(reveal.mock.contexts.at(-1)).toBe(said.closest('[role="status"]'));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }
  });
});

describe('another link in the same tool', () => {
  it('is saved without a question: the scores stay', async () => {
    show({ counts: { learners: 3, completed: 1 } });
    chooseCourseAction('Change tool');
    fireEvent.change(linkField(), { target: { value: `${URL_NOW}/2` } });
    press('Save');
    await waitFor(() =>
      expect(changeToolAction).toHaveBeenCalledWith(COURSE_ID, {
        toolId: OLD.id,
        url: `${URL_NOW}/2`,
      }),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('sends nothing when nothing was changed', async () => {
    show();
    chooseCourseAction('Change tool');
    press('Save');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(changeToolAction).not.toHaveBeenCalled();
  });
});

describe('a change that is refused', () => {
  it.each([
    [{ kind: 'wrong_link' } as const, 'Enter a full web address that starts with https://.'],
    [{ kind: 'long_link' } as const, /This address is too long/],
    [{ kind: 'wrong_tool' } as const, /This tool cannot be used/],
    [{ kind: 'conflict' } as const, /no longer opens an outside tool/],
  ])('%o is said in the form, which keeps what was entered', async (refusal, text) => {
    vi.mocked(changeToolAction).mockResolvedValue(refusal);
    show();
    chooseCourseAction('Change tool');
    fireEvent.change(linkField(), { target: { value: 'https://other.example.org' } });
    press('Save');
    expect(await screen.findByText(text)).toBeTruthy();
    expect(linkField().value).toBe('https://other.example.org');
  });
});
