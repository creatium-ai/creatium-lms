import { describe, expect, it } from 'vitest';
import { ADDRESS_ERRORS as E, SETTINGS_TEXT as T } from '../add-copy';
import {
  addressError,
  asKind,
  canBeFile,
  completed,
  nameOfNew,
  setAside,
  settingsText,
  shownOf,
  startOf,
  switchedTo,
  typedIn,
  type Adding,
} from '../adding';
import { withScheme } from '../../../_form/whole-address';

const WATCH = 'https://www.youtube.com/watch?v=abcDEF123_-';
const FILE = 'https://files.example.org/talk.mp4?signature=ab12';
const CODE = '<iframe src="https://coach.example.org/call?a=1&amp;b=2" allow="camera"></iframe>';
const typed = (kind: Adding['kind'], url: string) => typedIn(startOf(kind), { url });

describe('what a new lesson is', () => {
  it.each(['coach', 'roleplay', 'assessment', 'simulation', 'video'] as const)(
    'is the %s that was chosen, by link and by embed code',
    (kind) => {
      const link = shownOf(typed(kind, 'https://coach.example.org/call'));
      expect(link).toMatchObject({ kind: 'link', activity: kind, openIn: 'tab' });
      const embed = shownOf(typed(kind, CODE));
      expect(embed).toMatchObject({ kind: 'link', activity: kind, openIn: 'frame' });
      expect(embed.url).toBe('https://coach.example.org/call?a=1&b=2');
    },
  );

  it('is a web page without a label, also at the address of a video', () => {
    const page = { kind: 'link', activity: 'page', openIn: 'tab' };
    expect(shownOf(typed('link', 'https://example.org/guide.pdf'))).toMatchObject(page);
    expect(shownOf(typed('link', WATCH))).toMatchObject(page);
  });

  it('plays a video on the course page until its author says otherwise', () => {
    const video = typed('video', WATCH);
    expect(shownOf(video)).toMatchObject({ kind: 'link', activity: 'video', openIn: 'frame' });
    const inTab = typedIn(video, { openIn: 'tab' });
    expect(shownOf(typedIn(inTab, { url: `${WATCH}&t=90` })).openIn).toBe('tab');
  });

  it('is a video file where its name says so, or its author does', () => {
    expect(shownOf(typed('video', FILE)).kind).toBe('video');
    const unnamed = typed('video', 'https://files.example.org/v/12');
    expect(shownOf(unnamed).kind).toBe('link');
    expect(shownOf({ ...unnamed, isFile: true }).kind).toBe('video');
    expect(shownOf({ ...typed('video', FILE), isFile: false }).kind).toBe('link');
  });

  it('forgets that a link is a file, or is none, once it is another link', () => {
    const said = (url: string, isFile: boolean, next: string) =>
      shownOf(typedIn({ ...typed('video', url), isFile }, { url: next })).kind;
    const OTHER = 'https://files.example.org/other.mp4';
    expect(said(FILE, false, OTHER)).toBe('video');
    expect(said('https://files.example.org/v/12', true, 'https://example.org/page')).toBe('link');
    expect(said(FILE, false, FILE.replace('ab12', 'cd34'))).toBe('link');
    const kept = typedIn({ ...typed('video', FILE), isFile: false }, { title: 'A talk' });
    expect(shownOf(kept).kind).toBe('link');
  });

  it('is never a file at a page of videos, in an embed code or as another kind', () => {
    for (const adding of [typed('video', WATCH), typed('video', CODE), typed('coach', FILE)]) {
      expect(canBeFile(adding)).toBe(false);
      expect(shownOf({ ...adding, isFile: true }).kind).toBe('link');
    }
  });
});

describe('the way it is added', () => {
  it('follows what is pasted, whichever was asked for', () => {
    expect(typed('coach', CODE).format).toBe('embed');
    const asked = startOf('coach', 'embed');
    expect(typedIn(asked, { url: 'https://coach.example.org/call' }).format).toBe('link');
    expect(typedIn(asked, { url: 'coach.example.org/call' }).format).toBe('link');
    expect(typedIn(asked, { url: 'coach' }).format).toBe('embed');
  });

  it('gives back what each of the two held', () => {
    const embed = typed('coach', CODE);
    const link = switchedTo(embed, 'link', '');
    expect([link.format, shownOf(link).url, shownOf(link).openIn]).toEqual(['link', '', 'tab']);
    const again = switchedTo(link, 'embed', setAside(embed));
    expect(again.format).toBe('embed');
    expect(shownOf(again)).toMatchObject({
      url: 'https://coach.example.org/call?a=1&b=2',
      openIn: 'frame',
    });
  });

  it('keeps what was typed for another kind, but not the microphone', () => {
    const coach = typedIn(typed('coach', CODE), { title: 'First call', mayRecord: true });
    const roleplay = shownOf(asKind(coach, 'roleplay'));
    expect(roleplay).toMatchObject({ activity: 'roleplay', title: 'First call', mayRecord: false });
    expect(asKind(coach, 'coach')).toBe(coach);
  });
});

describe('the microphone and camera', () => {
  const OTHER = CODE.replace('coach.example.org', 'other.example.org');

  it.each(['coach', 'roleplay', 'simulation'] as const)(
    'of a %s are off until its author allows them, and at another site again',
    (kind) => {
      const adding = typed(kind, CODE);
      expect(shownOf(adding).mayRecord).toBe(false);
      const allowed = typedIn(adding, { mayRecord: true });
      expect(shownOf(typedIn(allowed, { title: 'First call' })).mayRecord).toBe(true);
      expect(shownOf(typedIn(allowed, { url: OTHER })).mayRecord).toBe(false);
    },
  );
});

describe('an address without its https://', () => {
  it('is not told to add that where something else is wrong with it', () => {
    const long = `example.org/${'a'.repeat(3000)}`;
    expect(addressError(typed('link', long), 'Too long')).toBe('Too long');
    expect(addressError(typed('link', 'guide'), 'Too long')).toBe(E.scheme);
  });

  const FILES = 'files.example.org';

  it('keeps what its author said of the file, also once the rest is typed', () => {
    const said = { ...typed('video', `${FILES}/v/12`), isFile: true };
    expect(canBeFile(completed(said))).toBe(true);
    expect(shownOf(completed(said))).toMatchObject({ kind: 'video', url: `https://${FILES}/v/12` });
    expect(typedIn(said, { url: `https://${FILES}/v/12` }).isFile).toBe(true);
    expect(typedIn(said, { url: `${FILES}/v/13` }).isFile).toBeNull();
  });

  it.each(['example.org', 'www.example.org/a?b=1', 'example.org:8080/a', 'example.org#top'])(
    'is made whole: %s',
    (typed) => expect(withScheme(` ${typed} `)).toBe(`https://${typed}`),
  );

  it.each([
    'https://example.org',
    'ftp://example.org',
    'javascript:alert(1)',
    'the guide',
    'me@example.org',
    'guide.pdf',
    'talk.mp4',
    'intro.webm',
    'Photo.JPG',
    'localhost:3000/a',
    '<iframe src="example.org"></iframe>',
    '',
  ])('is left as it was typed where it is something else: %s', (typed) =>
    expect(withScheme(typed)).toBe(typed),
  );
});

describe('the words about it', () => {
  it.each([
    [startOf('coach'), E.link],
    [startOf('coach', 'embed'), E.embed],
    [typed('coach', 'call'), E.scheme],
    [typed('coach', '<iframe title="A coach"></iframe>'), E.code],
    [typed('coach', 'ftp://coach.example.org'), 'as it was'],
  ])('say what to do about an address that will not do', (adding, words) => {
    expect(addressError(adding, 'as it was')).toBe(words);
  });

  it('name it by its address until it has a name', () => {
    const { filled } = typed('coach', 'https://coach.example.org/call/');
    expect(nameOfNew(filled.values)).toBe('coach.example.org/call');
    expect(nameOfNew({ ...filled.values, title: ' First call ' })).toBe('First call');
    expect(nameOfNew(typed('coach', '<iframe></iframe>').filled.values)).toBe('');
  });

  it('say where it opens and when it is done', () => {
    const page = typed('link', 'https://example.org/guide');
    expect(settingsText(shownOf(page))).toBe(`${T.tab} ${T.onConfirm}`);
    const once = typedIn(page, { completionRule: 'on_open' });
    expect(settingsText(shownOf(once))).toBe(`${T.tab} ${T.onOpen}`);
    // In a frame only the learner can say so.
    const framed = typedIn(once, { openIn: 'frame' });
    expect(settingsText(shownOf(framed))).toBe(`${T.frame} ${T.onConfirm}`);
    expect(settingsText(shownOf(typed('video', FILE)))).toBe(T.file('90'));
  });
});
