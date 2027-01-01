import { describe, expect, it } from 'vitest';
import { FIRST_DRAFT } from '../../draft';
import { checkedEntries, readEntries } from '../direct-lessons';

describe('direct course links', () => {
  it('uses local hints and leaves secrets out of suggested lesson names', () => {
    const rows = readEntries(
      'https://academy.example.org/first-call.mp4?tenant=sample\nhttps://learn.example.org/coach/first-meeting\nhttps://learn.example.org/roleplay/objections\nhttps://learn.example.org/assessment/lesson-1\nhttps://guide.example.org/pricing',
      [],
    );
    expect(rows.map((row) => row.kind)).toEqual([
      'video',
      'coach',
      'roleplay',
      'assessment',
      'link',
    ]);
    expect(rows[0]?.title).toBe('First call');
    expect(rows[1]?.title).toBe('First meeting');
  });
  it('adds valid addresses once in input order, with distinct draft keys, retaining invalid entries', () => {
    const rows = readEntries(
      'https://guide.example.org/one\nwrong\nhttps://guide.example.org/two',
      [],
    );
    const { accepted, remaining } = checkedEntries(rows, FIRST_DRAFT, 3);
    expect(accepted.map((item) => item.title)).toEqual(['One', 'Two']);
    expect(new Set(accepted.map((item) => item.key)).size).toBe(2);
    expect(accepted.every((item) => !item.libraryItemId)).toBe(true);
    expect(remaining).toMatchObject([{ raw: 'wrong', issue: expect.any(String) }]);
  });
  it('takes the address of an assignment somewhere else as a link', () => {
    const [row] = readEntries('https://learn.example.org/assignments/plan', []);
    expect(row?.kind).toBe('link');
  });
  it('takes an address without its https://, and names and kinds it like any other', () => {
    const rows = readEntries('example.org/first-steps\nyoutube.com/watch?v=abcDEF123_-', []);
    expect(rows.map(({ kind, title }) => [kind, title])).toEqual([
      ['link', 'First steps'],
      ['video', 'YouTube video'],
    ]);
    expect(
      checkedEntries(rows, FIRST_DRAFT, 2).accepted.map(({ content }) => content),
    ).toMatchObject([
      { url: 'https://example.org/first-steps' },
      { url: 'https://youtube.com/watch?v=abcDEF123_-' },
    ]);
  });
  it.each([
    ['https://vimeo.com/76979871', 'Vimeo video'],
    ['https://player.vimeo.com/video/76979871', 'Vimeo video'],
    ['https://youtu.be/abcDEF123_-', 'YouTube video'],
    ['https://www.youtube.com/embed/abcDEF123_-', 'YouTube video'],
    ['https://media.example.org/safe-lifting.mp4', 'Safe lifting'],
    ['https://vimeo.com/channels/talks', 'Talks'],
  ])('names %s "%s"', (address, name) => {
    expect(readEntries(address, [])[0]?.title).toBe(name);
  });
  it('honors the available space in the selected module', () => {
    const rows = readEntries('https://guide.example.org/one\nhttps://guide.example.org/two', []);
    const { accepted, remaining } = checkedEntries(rows, FIRST_DRAFT, 1);
    expect(accepted).toHaveLength(1);
    expect(remaining).toMatchObject([{ title: 'Two' }]);
  });
  it('keeps just the address of one multi-line embed and requires HTTPS for frames', () => {
    const html =
      '<iframe\n src="https://demo.example.org/coach/intro"\n allow="microphone"></iframe>';
    const rows = readEntries(html, []);
    const { accepted } = checkedEntries(rows, FIRST_DRAFT, 1);
    expect(accepted).toHaveLength(1);
    expect(accepted[0]?.content).toMatchObject({
      kind: 'link',
      url: 'https://demo.example.org/coach/intro',
      openIn: 'frame',
    });
    expect(JSON.stringify(accepted[0])).not.toContain('microphone');
    const http = readEntries('<iframe src="http://demo.example.org/intro"></iframe>', []);
    expect(checkedEntries(http, FIRST_DRAFT, 1).accepted).toEqual([]);
  });
});
