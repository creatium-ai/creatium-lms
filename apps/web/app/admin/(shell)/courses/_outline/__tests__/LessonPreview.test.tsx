import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { aCourse, aVideo, aCoach, aToolCourse } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { Curriculum } from '../Curriculum';
import { curriculumOf } from '../course-modules';

afterEach(cleanup);

const framed = (url: string, activity: 'video' | 'roleplay' = 'video') =>
  aCourse({
    content: { kind: 'link', url, activity, openIn: 'frame', completionRule: 'on_confirm' },
  });

function show(course: ReturnType<typeof aCourse>) {
  renderInTheme(<Curriculum labelledBy="curriculum" modules={curriculumOf(course)} />);
}

describe('admin lesson preview', () => {
  it('only loads the player on request, keeps the original link, and unloads on close', () => {
    const url = 'https://youtu.be/abcdefghijk';
    show(framed(url));
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('link').getAttribute('href')).toBe(url);
    fireEvent.click(screen.getByRole('button', { name: /Preview/ }));
    const dialog = screen.getByRole('dialog');
    const frame = dialog.querySelector('iframe');
    expect(frame?.src).toBe('https://www.youtube.com/embed/abcdefghijk');
    expect(frame?.hasAttribute('data-wide')).toBe(true);
    expect(frame?.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
    expect(frame?.getAttribute('allow')).toBe('autoplay; fullscreen');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('opens the watch page if an embedded video cannot play', () => {
    show(framed('https://www.youtube.com/embed/abcdefghijk'));
    fireEvent.click(screen.getByRole('button', { name: /Preview/ }));
    const link = within(screen.getByRole('dialog')).getByRole('link');
    expect(link.getAttribute('href')).toBe('https://www.youtube.com/watch?v=abcdefghijk');
  });

  it('shows an interactive lesson with its own shape and no recording grant', () => {
    show(framed('https://example.org/lesson', 'roleplay'));
    fireEvent.click(screen.getByRole('button', { name: /Preview/ }));
    const frame = screen.getByTitle('example.org/lesson');
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
    expect(frame.hasAttribute('data-wide')).toBe(false);
    expect(frame.getAttribute('allow')).toBe('autoplay; fullscreen');
  });

  it.each([
    aCourse(),
    aCoach(),
    aToolCourse(),
    aVideo(),
    framed('http://example.org/lesson'),
    framed('https://user:password@example.org/lesson'),
    framed('https://' + window.location.host + '/lesson'),
  ])('does not embed external-only, unsafe or tracked launches (%#)', (course) => {
    show(course);
    expect(screen.queryByRole('button', { name: /Preview/ })).toBeNull();
  });
});
