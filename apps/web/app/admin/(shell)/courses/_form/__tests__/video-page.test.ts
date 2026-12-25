import { describe, expect, it } from 'vitest';
import { EMPTY_LINK, filledIn } from '../link-shown';
import { asVideoLink, refusesPage } from '../video-page';

const WATCH = 'https://www.youtube.com/watch?v=abcDEF123_-';
const FILE = 'https://files.example.org/talk.mp4';
const video = (url: string) => ({ kind: 'video' as const, url });

describe('a video page given as a video file', () => {
  it('is refused, with the spaces of a paste too', () => {
    expect(refusesPage(video(WATCH), null)).toBe(true);
    expect(refusesPage(video(` ${WATCH} `), null)).toBe(true);
    expect(refusesPage(video(WATCH), video(FILE))).toBe(true);
    expect(refusesPage(video(WATCH), { kind: 'link', url: WATCH })).toBe(true);
  });

  it('stays where it was saved so', () => {
    expect(refusesPage(video(WATCH), video(WATCH))).toBe(false);
  });

  it.each([FILE, `${FILE}?signature=ab12`, 'https://files.example.org/talk', 'youtube', ''])(
    'is not what "%s" is',
    (url) => {
      expect(refusesPage(video(url), null)).toBe(false);
    },
  );

  it('is no concern of a link, or of a coach', () => {
    expect(refusesPage({ kind: 'link', url: WATCH }, null)).toBe(false);
    expect(refusesPage({ kind: 'coach', url: WATCH }, null)).toBe(false);
  });
});

describe('making it a link', () => {
  const typed = {
    ...EMPTY_LINK,
    ...{ kind: 'video' as const, title: 'Talk', minutes: '4', seconds: '10' },
  };

  it.each([WATCH, 'https://vimeo.com/76979871'])(
    'keeps what was typed, and plays %s on the course page',
    (url) => {
      const { values } = asVideoLink({ values: { ...typed, url } });
      expect(values).toEqual({
        ...{ ...typed, url },
        ...{ kind: 'link', activity: 'video', openIn: 'frame' },
      });
    },
  );

  it.each(['https://vimeo.com/channels/talks', 'http://www.youtube.com/watch?v=abcDEF123_-'])(
    'opens %s in a new tab, as a frame would stay empty',
    (url) => {
      expect(asVideoLink({ values: { ...typed, url } }).values).toMatchObject({
        ...{ kind: 'link', activity: 'video', openIn: 'tab' },
      });
    },
  );

  it('is undone by another address, for the video file that was asked for', () => {
    const link = asVideoLink({ values: { ...typed, url: WATCH } });
    expect(filledIn(link, { title: 'A talk' }).values.kind).toBe('link');
    expect(filledIn(link, { url: FILE }).values).toMatchObject({
      ...{ kind: 'video', activity: 'page', openIn: 'tab', url: FILE, minutes: '4' },
    });
  });
});
