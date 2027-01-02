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
const WAS = { was: { toolId: OLD.id, url: URL_NOW }, wasPublished: true };

type Changes = Partial<CourseScreenProps>;
const screenOf = (course: ReturnType<typeof aToolCourse>, changes: Changes) => (
  <CourseScreen
    view={{ kind: 'course', course }}
    assigned={null}
    learners={null}
    abilities={abilitiesOf(['courses.manage'])}
    mark={null}
    tools={{ kind: 'list', tools: [OLD, NEW] }}
    {...changes}
  />
);

/** What it returns shows the course as it was read again. */
function show(changes: Changes = {}, course = aToolCourse()) {
  const { rerender } = renderInTheme(screenOf(course, changes));
  fireEvent.click(screen.getByRole('tab', { name: /^Details/ }));
  return (now = course) => rerender(screenOf(now, changes));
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
    expect(changeToolAction).toHaveBeenCalledWith(COURSE_ID, { toolId: NEW.id, url: '', ...WAS });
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
  it.each([
    ['published_meanwhile', false, URL_NOW, /Someone else published this course/],
    ['conflict', true, URL_NOW + '/other', /course changed.*reload/i],
  ] as const)(
    'keeps the opening snapshot until review after %s',
    async (kind, published, latest, warning) => {
      vi.mocked(changeToolAction).mockResolvedValueOnce({ kind });
      const thumbnailUrl = 'https://example.org/practice.jpg';
      const refresh = show({}, aToolCourse({ published, thumbnailUrl }));
      chooseCourseAction('Change tool');
      const url = URL_NOW + '/mine';
      fireEvent.change(linkField(), { target: { value: url } });
      const newer = { toolId: OLD.id, url: latest };
      refresh(aToolCourse({ thumbnailUrl, content: { kind: 'lti', ...newer } }));
      press('Save');
      await screen.findByText(warning);
      expect(changeToolAction).toHaveBeenCalledWith(COURSE_ID, {
        toolId: OLD.id,
        url,
        was: WAS.was,
        wasPublished: published,
      });
      expect(linkField().value).toBe(url);
      press('Cancel');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      if (!published) {
        expect(router.refresh).toHaveBeenCalledOnce();
      }
      chooseCourseAction('Change tool');
      expect(linkField().value).toBe(newer.url);
      fireEvent.change(linkField(), { target: { value: url } });
      press('Save');
      await waitFor(() => expect(changeToolAction).toHaveBeenCalledTimes(2));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(changeToolAction).toHaveBeenLastCalledWith(COURSE_ID, {
        toolId: OLD.id,
        url,
        was: newer,
        wasPublished: true,
      });
    },
  );

  it('is saved without a question: the scores stay', async () => {
    show({ counts: { learners: 3, completed: 1 } });
    chooseCourseAction('Change tool');
    fireEvent.change(linkField(), { target: { value: `${URL_NOW}/2` } });
    press('Save');
    await waitFor(() =>
      expect(changeToolAction).toHaveBeenCalledWith(COURSE_ID, {
        toolId: OLD.id,
        url: `${URL_NOW}/2`,
        ...WAS,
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

describe('after a change to another tool that got no answer', () => {
  const SOME = { counts: { learners: 3, completed: 1 } };
  const LINK = 'https://tool.example.org/part-2';
  const closed = (role: 'dialog' | 'alertdialog' = 'dialog') =>
    waitFor(() => expect(screen.queryByRole(role)).toBeNull());

  /** The course may open the new tool by now, and the form says that no answer came. */
  async function changeWithoutAnswer(course = aToolCourse()) {
    vi.mocked(changeToolAction).mockRejectedValueOnce(new Error('lost'));
    const again = show(SOME, course);
    chooseCourseAction('Change tool');
    choose(NEW.name);
    press('Save');
    fireEvent.click(within(await question()).getByRole('button', { name: 'Change tool' }));
    await screen.findByText(/could not be reached/);
    await closed('alertdialog');
    return again;
  }
  async function cancel(): Promise<void> {
    press('Cancel');
    await closed();
  }
  function saveAnotherLink(): void {
    fireEvent.change(linkField(), { target: { value: LINK } });
    press('Save');
  }

  it('reads the course again on Cancel, and nothing while the form is open', async () => {
    await changeWithoutAnswer();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox').textContent).toContain(NEW.name);
    await cancel();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('still asks about scores when a course read arrived before the save answered', async () => {
    const saving = Promise.withResolvers<never>();
    vi.mocked(changeToolAction).mockReturnValueOnce(saving.promise);
    const again = show(SOME);
    chooseCourseAction('Change tool');
    choose(NEW.name);
    press('Save');
    fireEvent.click(within(await question()).getByRole('button', { name: 'Change tool' }));
    expect(changeToolAction).toHaveBeenCalledTimes(1);
    again(aToolCourse());
    saving.reject(new Error('lost'));
    await screen.findByText(/could not be reached/);
    await closed('alertdialog');
    choose(OLD.name);
    saveAnotherLink();
    await question();
    expect(changeToolAction).toHaveBeenCalledTimes(1);
  });

  it('says nothing was saved when the course check failed and keeps the known tool', async () => {
    vi.mocked(changeToolAction).mockResolvedValueOnce({ kind: 'not_checked', requestId: 'req-4' });
    show(SOME);
    chooseCourseAction('Change tool');
    saveAnotherLink();
    await screen.findByText(/could not check the course.*nothing was saved.*Reference req-4/i);
    expect(linkField().value).toBe(LINK);
    await cancel();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('takes a failure that nobody can explain for no answer: a gateway can say that', async () => {
    vi.mocked(changeToolAction).mockResolvedValueOnce({ kind: 'failed', requestId: null });
    show({ counts: { learners: 3, completed: 1 } });
    chooseCourseAction('Change tool');
    saveAnotherLink();
    await screen.findByText(/Something went wrong on our side/);
    await cancel();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('goes on from the tool that was saved, once the course was read again', async () => {
    const again = await changeWithoutAnswer();
    await cancel();
    again(aToolCourse({ content: { kind: 'lti', toolId: NEW.id, url: URL_NOW } }));
    chooseCourseAction('Change tool');
    expect(screen.getByRole('combobox').textContent).toContain(NEW.name);
    saveAnotherLink();
    await waitFor(() => expect(changeToolAction).toHaveBeenCalledTimes(2));
    expect(changeToolAction).toHaveBeenLastCalledWith(COURSE_ID, {
      toolId: NEW.id,
      url: LINK,
      was: { toolId: NEW.id, url: URL_NOW },
      wasPublished: true,
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it.each([
    ['had no answer yet', () => undefined],
    ['found no LMS, and the page is drawn as it was', (again: () => void) => again()],
  ])('asks before only the link is changed, when that read %s', async (_how, comes) => {
    const again = await changeWithoutAnswer();
    await cancel();
    comes(again);
    chooseCourseAction('Change tool');
    saveAnotherLink();
    const asked = within(await question());
    expect(changeToolAction).toHaveBeenCalledTimes(1);
    fireEvent.click(asked.getByRole('button', { name: 'Change tool' }));
    await waitFor(() =>
      expect(changeToolAction).toHaveBeenLastCalledWith(COURSE_ID, {
        toolId: OLD.id,
        url: LINK,
        ...WAS,
      }),
    );
  });

  it('sends the tool of before when it is chosen again: the course may not open it', async () => {
    await changeWithoutAnswer();
    choose(OLD.name);
    expect(linkField().value).toBe(URL_NOW);
    press('Save');
    fireEvent.click(within(await question()).getByRole('button', { name: 'Change tool' }));
    await waitFor(() =>
      expect(changeToolAction).toHaveBeenLastCalledWith(COURSE_ID, {
        toolId: OLD.id,
        url: URL_NOW,
        ...WAS,
      }),
    );
  });

  it('asks too when a change was saved, and the course was not read again yet', async () => {
    show(SOME);
    chooseCourseAction('Change tool');
    choose(NEW.name);
    press('Save');
    fireEvent.click(within(await question()).getByRole('button', { name: 'Change tool' }));
    await closed('alertdialog');
    chooseCourseAction('Change tool');
    saveAnotherLink();
    await question();
    expect(changeToolAction).toHaveBeenCalledTimes(1);
  });

  it('reads nothing again on Cancel when nothing was sent, or it was refused', async () => {
    vi.mocked(changeToolAction).mockResolvedValue({ kind: 'wrong_link' });
    show(SOME);
    chooseCourseAction('Change tool');
    await cancel();
    chooseCourseAction('Change tool');
    saveAnotherLink();
    await screen.findByText(/full web address/);
    await cancel();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe('a change that is refused', () => {
  it.each([
    [{ kind: 'wrong_link' } as const, 'Enter a full web address that starts with https://.'],
    [{ kind: 'long_link' } as const, /This address is too long/],
    [{ kind: 'wrong_tool' } as const, /This tool cannot be used/],
    [
      { kind: 'unreachable', requestId: 'req-3' } as const,
      /reply could not be read.*Reference req-3/,
    ],
    [{ kind: 'unreachable', requestId: null } as const, /reply could not be read/],
    [{ kind: 'conflict' } as const, /course changed.*reload/i],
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
