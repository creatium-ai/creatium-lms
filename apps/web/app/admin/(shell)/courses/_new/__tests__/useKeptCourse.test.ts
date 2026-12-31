import { act, cleanup, renderHook } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_FORM, type FieldErrors, type FormValues } from '../../_form/course-form';
import { FIRST_DRAFT } from '../../_modules/draft';
import { NEW_EDIT, type Edit } from '../../_modules/edit';
import { keepCourse, ownerOf, readKeptCourse } from '../kept-course';
import type { Step } from '../steps';
import { useKeptCourse } from '../useKeptCourse';

const NAMED: FormValues = { ...EMPTY_FORM, title: 'Price talk' };
const WITH_PAGE: FormValues = { ...NAMED, url: 'https://learn.example.org/price-talk' };

const ADMIN = ownerOf({ id: 'a-person', organisationId: 'an-organisation' });
const ANOTHER = ownerOf({ id: 'another-person', organisationId: 'an-organisation' });

interface Typed {
  step: Step;
  values: FormValues;
}

const put = vi.fn<(values: FormValues) => void>();
const putEdit = vi.fn<(edit: Edit) => void>();
const setErrors = vi.fn<(errors: FieldErrors) => void>();
const setNoUpload = vi.fn<(isLost: boolean) => void>();

/** What Next.js was told about. It listens only once its own effect has run, after the page's. */
const heard: string[] = [];
function Router({ children }: { children: ReactNode }): ReactNode {
  useEffect(() => {
    const real = window.history.replaceState;
    window.history.replaceState = (...args) => {
      real.apply(window.history, args);
      heard.push(String(args[2]));
    };
    return () => {
      window.history.replaceState = real;
    };
  }, []);
  return children;
}

/** The hook as the wizard uses it: nothing counts as typed while the form is the empty one. */
function wizard(start: Typed = { step: 'details', values: EMPTY_FORM }) {
  return renderHook(
    ({ step, values }: Typed) =>
      useKeptCourse(
        {
          owner: ADMIN,
          step,
          values,
          edit: NEW_EDIT,
          hasOwnPicture: false,
          touched: values !== EMPTY_FORM,
        },
        { setValues: put, setEdit: putEdit, setErrors, setNoUpload },
      ),
    { initialProps: start, wrapper: Router },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  heard.length = 0;
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/admin/courses/new');
});

afterEach(cleanup);

describe('keeping a new course while it is typed', () => {
  it('keeps nothing before anything is typed', () => {
    const { result } = wizard();
    expect(readKeptCourse(ADMIN)).toBeNull();
    expect(result.current.restored).toBe(false);
    expect(put).not.toHaveBeenCalled();
  });

  it('keeps every change with the step it was made on', () => {
    const { rerender } = wizard();
    rerender({ step: 'details', values: NAMED });
    expect(readKeptCourse(ADMIN)).toEqual({ step: 'details', values: NAMED, edit: NEW_EDIT });
    rerender({ step: 'content', values: WITH_PAGE });
    expect(readKeptCourse(ADMIN)).toEqual({ step: 'content', values: WITH_PAGE, edit: NEW_EDIT });
  });
});

describe('coming back to a new course this tab kept', () => {
  it('puts back what was typed and goes to the step it was left on', () => {
    keepCourse(ADMIN, { step: 'content', values: WITH_PAGE, edit: NEW_EDIT });
    wizard();
    expect(put).toHaveBeenCalledExactlyOnceWith(WITH_PAGE);
    expect(putEdit).toHaveBeenCalledExactlyOnceWith(NEW_EDIT);
    expect(window.location.search).toBe('?step=content');
  });

  it('tells the router the step when the address is opened afresh', () => {
    keepCourse(ADMIN, { step: 'preview', values: WITH_PAGE, edit: NEW_EDIT });
    wizard();
    expect(heard).toContain('/admin/courses/new?step=preview');
  });

  it('shows the notice when the fields return before the router changes step', () => {
    keepCourse(ADMIN, { step: 'content', values: WITH_PAGE, edit: NEW_EDIT });
    const { result, rerender } = wizard();
    rerender({ step: 'details', values: WITH_PAGE });
    expect(result.current.restored).toBe(true);
  });

  it('says so on the step it was left on, and on no other', () => {
    keepCourse(ADMIN, { step: 'content', values: WITH_PAGE, edit: NEW_EDIT });
    const { result, rerender } = wizard();
    expect(result.current.restored).toBe(false);
    rerender({ step: 'content', values: WITH_PAGE });
    expect(result.current.restored).toBe(true);
    rerender({ step: 'preview', values: WITH_PAGE });
    expect(result.current.restored).toBe(false);
  });

  it('does not put back what another person left in the tab, and clears it', () => {
    keepCourse(ANOTHER, { step: 'content', values: WITH_PAGE, edit: NEW_EDIT });
    const { result } = wizard();
    expect(put).not.toHaveBeenCalled();
    expect(result.current.restored).toBe(false);
    expect(window.location.search).toBe('');
    expect(readKeptCourse(ANOTHER)).toBeNull();
  });

  it('does not put back what is not a new course', () => {
    window.sessionStorage.setItem('open-lms.new-course.v3', '{"step":"content"}');
    const { result } = wizard();
    expect(put).not.toHaveBeenCalled();
    expect(result.current.restored).toBe(false);
  });
});

describe('starting again', () => {
  it('empties the form of what was typed and of its errors, and clears what was kept', () => {
    keepCourse(ADMIN, { step: 'details', values: NAMED, edit: NEW_EDIT });
    const { result, rerender } = wizard();
    rerender({ step: 'details', values: NAMED });
    act(() => result.current.startAgain());
    expect(put).toHaveBeenLastCalledWith(EMPTY_FORM);
    expect(setErrors).toHaveBeenLastCalledWith({});
    expect(readKeptCourse(ADMIN)).toBeNull();
    expect(result.current.restored).toBe(false);
  });

  it('keeps what is typed after it', () => {
    keepCourse(ADMIN, { step: 'details', values: NAMED, edit: NEW_EDIT });
    const { result, rerender } = wizard();
    act(() => result.current.startAgain());
    rerender({ step: 'details', values: EMPTY_FORM });
    expect(readKeptCourse(ADMIN)).toBeNull();
    rerender({ step: 'details', values: { ...EMPTY_FORM, title: 'Another course' } });
    expect(readKeptCourse(ADMIN)?.values.title).toBe('Another course');
  });
});

describe('a course that was saved or given up', () => {
  it('is forgotten, and a later step change does not keep it again', () => {
    const { result, rerender } = wizard({ step: 'preview', values: WITH_PAGE });
    expect(readKeptCourse(ADMIN)).not.toBeNull();
    act(() => result.current.forget());
    expect(readKeptCourse(ADMIN)).toBeNull();
    rerender({ step: 'content', values: WITH_PAGE });
    expect(readKeptCourse(ADMIN)).toBeNull();
  });
});

describe('a course while it is being saved', () => {
  it('is marked in the tab at once, before any answer', () => {
    const { result } = wizard({ step: 'preview', values: WITH_PAGE });
    act(() => {
      const { key } = result.current.markSent(WITH_PAGE);
      expect(readKeptCourse(ADMIN)?.sent).toEqual({ key, tries: [WITH_PAGE] });
    });
    act(() => {
      result.current.markMade('a-course');
      expect(readKeptCourse(ADMIN)).toMatchObject({ courseId: 'a-course' });
    });
    // Kept, so a later try asks for this course again and compares what it has.
    expect(readKeptCourse(ADMIN)?.sent).toMatchObject({ tries: [WITH_PAGE] });
    const sent = { ...NEW_EDIT, sent: [{ draft: FIRST_DRAFT, since: [] }] };
    act(() => {
      result.current.markEdit(sent);
      expect(readKeptCourse(ADMIN)?.edit).toEqual(sent);
    });
    expect(result.current.courseId).toBe('a-course');
  });

  it('is an ordinary one again once the save was refused', () => {
    const { result } = wizard({ step: 'preview', values: WITH_PAGE });
    // The save goes on with what it was given when it started.
    const { markSent, markRefused } = result.current;
    act(() => {
      markSent(WITH_PAGE);
      markRefused();
    });
    expect(result.current.sent).toBeNull();
    expect(readKeptCourse(ADMIN)?.sent).toBeUndefined();
  });

  it('has one key for every try, and another once its course was deleted', () => {
    const { result } = wizard({ step: 'preview', values: WITH_PAGE });
    const keys: string[] = [];
    const sends = () => void keys.push(result.current.markSent(WITH_PAGE).key);
    act(sends);
    act(sends);
    act(() => result.current.markMade(null));
    act(sends);

    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('gives the forms sent before this one, the newest ten of them', () => {
    const { result } = wizard({ step: 'preview', values: WITH_PAGE });
    let earlier: readonly unknown[] = [];
    for (let at = 0; at < 12; at += 1) {
      act(() => {
        ({ earlier } = result.current.markSent({ ...WITH_PAGE, title: `Try ${at}` }));
      });
    }

    expect(earlier).toHaveLength(10);
    expect(earlier.at(-1)).toMatchObject({ title: 'Try 10' });
  });
});
