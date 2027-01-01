import { MAX_LIST_DEPTH, type PageDoc } from '@open-lms/contracts';
import { describe, expect, it, vi } from 'vitest';
import { linesOf, pageOf, picturesOf, readText } from '../html/page.js';

const PICTURE = 'pictures/1.png';

/** The page of a text, and how often something in it was lost. */
function read(html: string, format = '1') {
  const onLost = vi.fn();
  const tree = readText(html, format);
  if (!tree) {
    throw new Error('too long');
  }
  const pictureAt = (address: string) => (address === 'in.png' ? PICTURE : undefined);
  const page = pageOf(tree, { pictureAt, onLost });
  return { page, blocks: (page as PageDoc).content, lost: onLost.mock.calls.length };
}
const text = (words: string, ...marks: object[]) => ({
  ...{ type: 'text', text: words },
  ...(marks.length > 0 && { marks }),
});
const line = (...content: object[]) => ({ type: 'paragraph', content });

describe('a text of Moodle as a page', () => {
  it('keeps headings, words, lists, quotes and rules', () => {
    const { blocks, lost } = read(`
      <h3>Before a fire</h3>
      <p>Know   the <b>way <i>out</i></b>.<br>Always.</p>
      <ul><li>Stairs</li><li>Doors<ol><li>Left</li></ol></li></ul>
      <blockquote><p>Stay calm</p></blockquote><hr><h5>After</h5>`);
    const bold = { type: 'bold' };
    expect(blocks).toEqual([
      { type: 'heading', attrs: { level: 2 }, content: [text('Before a fire')] },
      line(
        ...[text('Know the '), text('way ', bold), text('out', bold, { type: 'italic' })],
        ...[text('.'), { type: 'hardBreak' }, text('Always.')],
      ),
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [line(text('Stairs'))] },
          {
            type: 'listItem',
            content: [
              line(text('Doors')),
              {
                type: 'orderedList',
                content: [{ type: 'listItem', content: [line(text('Left'))] }],
              },
            ],
          },
        ],
      },
      { type: 'blockquote', content: [line(text('Stay calm'))] },
      { type: 'horizontalRule' },
      { type: 'heading', attrs: { level: 3 }, content: [text('After')] },
    ]);
    expect(lost).toBe(0);
  });

  it('has no script, style, handler or frame of another kind', () => {
    const { page } = read(`
      <style>p { background: url(https://spy.example.test) }</style>
      <p onclick="steal()" style="position:fixed">Read <script>steal()</script>this</p>
      <iframe src="javascript:steal()"></iframe><iframe srcdoc="<p>steal</p>"></iframe>
      <iframe src="http://old.example.test"></iframe><object data="steal.swf"></object>
      <svg onload="steal()"><text>steal</text></svg><form action="/steal"><input value="steal"></form>
      <constructor>And more</constructor><noscript>steal</noscript><!-- steal -->`);
    expect(page).toEqual({ type: 'doc', content: [line(text('Read this')), expect.anything()] });
    expect(JSON.stringify(page)).toContain('And more');
    expect(JSON.stringify(page)).not.toMatch(/steal|spy|position|old/);
  });

  it('keeps links to web pages only, and the words of the others', () => {
    const { blocks, lost } = read(
      '<p><a href="https://example.test/a">One</a> <a href="javascript:steal()">two</a> ' +
        '<a href="$@PAGEVIEWBYID*12@$">three</a></p>',
    );
    const link = { type: 'link', attrs: { href: 'https://example.test/a' } };
    expect(blocks).toEqual([line(text('One', link), text(' two three'))]);
    expect(lost).toBe(2);
  });

  it('has pictures of the backup, also those in a list or a table, and says when one is lost', () => {
    const { blocks, lost } = read(
      '<ul><li>One <img src="in.png" alt=" The  exit "></li></ul>' +
        '<table><tr><td>Two<img src="in.png"></td></tr></table><img src="https://a.test/b.png">',
    );
    expect(blocks.map(({ type }) => type)).toEqual(['bulletList', 'image', 'table', 'image']);
    expect(blocks[1]).toEqual({ type: 'image', attrs: { pictureId: PICTURE, alt: 'The exit' } });
    expect(lost).toBe(1);
    const tree = readText('<img src="a"><p><img src="a"><img src="b"></p>', '1');
    expect(tree && picturesOf(tree)).toEqual(['a', 'b']);
  });

  it('has frames and videos that are on the web by https', () => {
    const { blocks } = read(
      '<iframe src="https://play.example.test/1"></iframe>' +
        '<video><source src="https://play.example.test/2.mp4"></video>',
    );
    expect(blocks).toEqual([
      {
        type: 'embed',
        attrs: { url: 'https://play.example.test/1', title: 'play.example.test' },
      },
      { type: 'video', attrs: { url: 'https://play.example.test/2.mp4' } },
    ]);
  });

  it('keeps a table, and makes lines of one with gaps', () => {
    const { blocks } = read(
      '<table><thead><tr><th colspan="2">Floors</th></tr></thead>' +
        '<tbody><tr><td>1</td><td><ul><li>Two</li></ul></td></tr></tbody></table>' +
        '<table><tr><td>A</td><td>B</td></tr><tr><td>C</td></tr></table>',
    );
    const [table, ...lines] = blocks;
    expect(table).toMatchObject({
      type: 'table',
      content: [
        { content: [{ type: 'tableHeader', attrs: { colspan: 2, rowspan: 1 } }] },
        { content: [{ type: 'tableCell' }, { content: [line(text('Two'))] }] },
      ],
    });
    expect(lines).toEqual([line(text('A')), line(text('B')), line(text('C'))]);
  });

  it('takes a list that is too deep as lines of the last one', () => {
    const deep = MAX_LIST_DEPTH + 3;
    const { page } = read('<ul><li>x'.repeat(deep) + '</li></ul>'.repeat(deep));
    expect(JSON.stringify(page).match(/bulletList/g)).toHaveLength(MAX_LIST_DEPTH);
    expect(JSON.stringify(page).match(/"text":"x"/g)).toHaveLength(deep);
  });

  it('keeps each line and space of code', () => {
    const { blocks } = read('<pre>if (a) {\n  b();\n}</pre>');
    const code = { type: 'code' };
    const space = '\u00a0';
    expect(blocks).toEqual([
      line(
        ...[text('if (a) {', code), { type: 'hardBreak' }, text(`${space}${space}b();`, code)],
        ...[{ type: 'hardBreak' }, text('}', code)],
      ),
    ]);
  });

  it('reads plain text and Markdown as they were typed', () => {
    const { blocks } = read('<b>1</b> & 2\n# Three', '2');
    expect(blocks).toEqual([line(text('<b>1</b> & 2'), { type: 'hardBreak' }, text('# Three'))]);
    expect(linesOf('One\nTwo', '0', () => undefined)).toEqual(['One Two']);
  });

  it('is empty without words or pictures, and never longer than a page can be', () => {
    expect(read('<p>&nbsp;</p><div><br></div>\0').page).toBe('empty');
    expect(read(`<p>${'x'.repeat(200_000)}</p>`).page).toBe('too_long');
    expect(read('<img src="in.png">'.repeat(51)).page).toBe('too_long');
    expect(readText('<b>'.repeat(20_001), '1')).toBeUndefined();
    expect(readText('x'.repeat(1_000_001), '1')).toBeUndefined();
    expect(readText('<div>'.repeat(300), '1')).toBeUndefined();
  });
});
