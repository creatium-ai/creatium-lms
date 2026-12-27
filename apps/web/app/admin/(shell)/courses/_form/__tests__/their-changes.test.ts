import { describe, expect, it } from 'vitest';
import { EMPTY_FORM, type FormValues } from '../course-form';
import type { SeenFile } from '../seen-form';
import { withTheirs } from '../their-changes';

const WAS: FormValues = {
  ...EMPTY_FORM,
  title: 'Price talk',
  objectives: 'Ask first',
  url: 'https://a.example.org/',
};
const seen = (initial: Partial<FormValues>, file: SeenFile | null = null) => ({
  initial: { ...WAS, ...initial },
  file,
});
const over = (typed: Partial<FormValues>, now: Partial<FormValues>, file?: SeenFile) =>
  withTheirs(seen({}), { ...WAS, ...typed }, seen(now, file));
const said = (typed: Partial<FormValues>, now: Partial<FormValues>) =>
  over(typed, now).clashes.map(({ label, theirs }) => `${label} is now ${theirs}`);

describe('what someone else saved while a course form was open', () => {
  it('comes into the form beside what was typed', () => {
    const kept = over({ title: 'Mine', coverPhoto: 'desk' }, { description: 'Theirs' });
    expect(kept.values).toEqual({
      ...WAS,
      title: 'Mine',
      coverPhoto: 'desk',
      description: 'Theirs',
    });
    expect(kept).toMatchObject({ clashes: [], hasOthers: true });
  });

  it('is named where both changed the same, and what was typed stays', () => {
    const kept = over({ title: 'Mine' }, { title: 'Theirs' });
    expect(kept.values.title).toBe('Mine');
    expect(kept.clashes).toEqual([{ label: 'Course name', theirs: '“Theirs”' }]);
    expect(kept.hasOthers).toBe(false);
  });

  it.each<[string, Partial<FormValues>, Partial<FormValues>, Partial<FormValues>]>([
    ['theirs while I left it alone', {}, { inOrder: true }, { inOrder: true }],
    ['mine when I changed it', { inOrder: true }, { inOrder: false }, { inOrder: true }],
    ['gone with the lessons', { inOrder: true }, { inOrder: undefined }, { inOrder: undefined }],
  ])('has the order of the lessons as %s', (_, typed, now, shown) => {
    const was = seen({ inOrder: false });
    const kept = withTheirs(was, { ...was.initial, title: 'Mine', ...typed }, seen(now));
    expect(kept.values).toEqual({ ...WAS, title: 'Mine', ...shown });
    expect(kept.clashes).toEqual([]);
    expect(kept.hasOthers).toBe(typed.inOrder === undefined);
  });

  describe('after a save of mine without an answer', () => {
    const after = (
      typed: Partial<FormValues>,
      now: Partial<FormValues>,
      lost: Partial<FormValues>,
    ) => withTheirs(seen({}), { ...WAS, ...typed }, seen(now), [{ ...WAS, ...lost }]);

    it('keeps the old name I put back, and calls my own no change of theirs', () => {
      const now = { title: 'Mine', description: 'Theirs' };
      const kept = after({ title: WAS.title }, now, { title: 'Mine' });
      expect(kept.values).toMatchObject({ title: WAS.title, description: 'Theirs' });
      expect(kept).toMatchObject({ clashes: [], hasOthers: true });
    });

    it('names a name they typed over mine, and keeps the old one I put back', () => {
      const kept = after({ title: WAS.title }, { title: 'Theirs' }, { title: 'Mine' });
      expect(kept.values.title).toBe(WAS.title);
      expect(kept.clashes).toEqual([{ label: 'Course name', theirs: '“Theirs”' }]);
      expect(kept.hasOthers).toBe(false);
    });

    it('knows my own address as it was stored', () => {
      const [mine, stored] = [
        { url: 'https://mine.example.org' },
        { url: 'https://mine.example.org/' },
      ];
      expect(after({}, stored, mine)).toMatchObject({ values: { url: WAS.url }, clashes: [] });
    });

    it('names the old name they put back over mine, and keeps mine', () => {
      const kept = after({ title: 'Mine' }, {}, { title: 'Mine' });
      expect(kept.values.title).toBe('Mine');
      expect(kept.clashes).toEqual([{ label: 'Course name', theirs: '“Price talk”' }]);
    });

    it('keeps the order of the lessons as I put it back', () => {
      const [off, on] = [{ inOrder: false }, { inOrder: true }];
      const kept = withTheirs(seen(off), { ...WAS, ...off }, seen(on), [{ ...WAS, ...on }]);
      expect(kept).toMatchObject({ values: off, clashes: [], hasOthers: false });
      const untouched = withTheirs(seen(off), { ...WAS, ...off }, seen(on), [{ ...WAS, ...off }]);
      expect(untouched).toMatchObject({ values: on, clashes: [], hasOthers: true });
    });

    it('takes what they gave a field that I never touched', () => {
      const kept = after({ title: 'Mine' }, { description: 'Theirs' }, { title: 'Mine' });
      expect(kept.values.description).toBe('Theirs');
      expect(kept.hasOthers).toBe(true);
    });
  });

  it.each<[string, Partial<FormValues>, Partial<FormValues>]>([
    ['an address', { url: 'https://mine.example.org' }, { url: 'https://mine.example.org/' }],
    ['a line', { objectives: 'Ask  twice' }, { objectives: 'Ask twice' }],
    ['a text', { description: 'One\r\nTwo ' }, { description: 'One\nTwo' }],
  ])('is no difference where %s was typed otherwise and stored so', (_, typed, now) => {
    expect(over(typed, now)).toMatchObject({ clashes: [], hasOthers: false });
  });

  it('is no difference where both typed the same', () => {
    expect(said({ title: 'Same' }, { title: 'Same' })).toEqual([]);
  });

  it('is told on one line, cut when it is long, and called empty when it is', () => {
    const [long] = said({ description: 'Mine' }, { description: `One\ntwo ${'x'.repeat(200)}` });
    expect(long).toBe(`Description is now “One two ${'x'.repeat(72)}…”`);
    expect(said({ title: 'Mine' }, { title: '🧯'.repeat(81) })).toEqual([
      `Course name is now “${'🧯'.repeat(80)}…”`,
    ]);
    const learn = (objectives: string) => said({ objectives: 'Mine' }, { objectives });
    expect(learn('')).toEqual(['What people learn is now empty']);
    expect(learn('Ask\nListen')).toEqual(['What people learn is now “Ask Listen”']);
  });

  it('takes what the course opens from one of the two, never half of each', () => {
    const video = { kind: 'video', url: 'https://b.example.org/v.mp4', minutes: '3', seconds: '5' };
    const theirs = video as Partial<FormValues>;
    const kept = over({ url: 'https://mine.example.org/' }, theirs);
    expect(kept.values).toMatchObject({ kind: 'link', url: 'https://mine.example.org/' });
    expect(kept.values).toMatchObject({ minutes: '', seconds: '' });
    expect(kept.clashes).toEqual([
      {
        label: 'What it opens',
        theirs: '“https://b.example.org/v.mp4”, a video of 3:05, done at 90%',
      },
    ]);
  });

  it.each([
    [
      { completionRule: 'on_open' },
      '“https://a.example.org/”, a page or PDF, done once it is opened',
    ],
    [{ url: '' }, 'empty'],
  ] as const)('says what it opens now: %o', (now, words) => {
    expect(said({ url: 'https://mine.example.org/' }, now)).toEqual([
      `What it opens is now ${words}`,
    ]);
  });

  describe('when it was an uploaded file', () => {
    const FILE = { kind: 'video', url: '', percent: '70' } as const;
    const OLD = { videoId: '1', fileName: 'old.mp4' };
    const NEW = { videoId: '2', fileName: 'new.mp4' };
    const LINK = { kind: 'link', url: 'https://mine.example.org/' } as const;
    const replaced = (typed: Partial<FormValues>, now = seen(FILE, NEW)) =>
      withTheirs(seen(FILE, OLD), { ...WAS, ...FILE, ...typed }, now);

    it.each([
      ['a link', LINK],
      ['another share to watch', { percent: '95' }],
    ])('names the file that is there now to who typed %s', (_, typed) => {
      const kept = replaced(typed);
      expect(kept.clashes).toEqual([
        { label: 'What it opens', theirs: '“new.mp4”, an uploaded video, done at 70%' },
      ]);
      expect(kept.values).toEqual({ ...WAS, ...FILE, ...typed });
    });

    it('says that they changed something when nobody typed over it', () => {
      expect(replaced({ title: 'Mine' })).toMatchObject({ clashes: [], hasOthers: true });
    });

    it('is no difference where both gave it the same link', () => {
      expect(replaced(LINK, seen({ ...FILE, ...LINK })).clashes).toEqual([]);
    });
  });
});
