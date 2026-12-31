import { PageDocInput } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { cleanPaste, losesPictures, preparePaste } from '../paste';

/** What is kept of something that was pasted, by the real editor. */
function pasted(html: string) {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: EXTENSIONS,
    editorProps: { transformPastedHTML: cleanPaste },
  });
  // A paste, not "content": the editor treats white space in the two in different ways.
  editor.view.pasteHTML(html, new Event('paste') as ClipboardEvent);
  const doc = cleanDoc(editor.getJSON());
  editor.destroy();
  // Whatever comes out is something the API takes.
  expect(PageDocInput.parse(doc)).toEqual(doc);
  return doc.content;
}
const words = (text: string, ...marks: object[]) => ({
  type: 'text',
  text,
  ...(marks.length > 0 ? { marks } : {}),
});
const line = (...content: object[]) => ({ type: 'paragraph', content });
const item = (...content: object[]) => ({ type: 'listItem', content });

describe('a paste from Google Docs', () => {
  it('keeps headings, bold, links and lists, and drops the look', () => {
    const html = [
      '<b style="font-weight:normal;" id="docs-internal-guid-1">',
      '<h1 dir="ltr"><span style="font-size:20pt;color:#ff0000">Before you call</span></h1>',
      '<p><span style="font-weight:400">Read the </span><span style="font-weight:700">file</span></p>',
      '<p><a href="https://example.org/guide"><span style="text-decoration:underline">The guide</span></a></p>',
      '<ul><li><p><span>One</span></p></li><ul><li><p><span>Inside</span></p></li></ul></ul></b>',
    ].join('');
    expect(pasted(html)).toEqual([
      { type: 'heading', attrs: { level: 2 }, content: [words('Before you call')] },
      line(words('Read the '), words('file', { type: 'bold' })),
      line(words('The guide', { type: 'link', attrs: { href: 'https://example.org/guide' } })),
      {
        type: 'bulletList',
        content: [
          item(line(words('One')), {
            type: 'bulletList',
            content: [item(line(words('Inside')))],
          }),
        ],
      },
    ]);
  });
});

describe('a paste with pictures', () => {
  const picture = '<p><span><img src="https://docs.example.org/a.png" width="600"></span></p>';

  it('leaves no empty line where a picture was, and tells that it is left out', () => {
    const html = `<p>Before</p>${picture}<p>After <img src="https://docs.example.org/b.png"></p>`;
    expect(pasted(html)).toEqual([line(words('Before')), line(words('After'))]);
    expect(losesPictures(html)).toBe(true);
  });

  it('says nothing about words alone, or about a picture nobody sees', () => {
    expect(losesPictures('<p>Only words</p>')).toBe(false);
    expect(losesPictures('<p>Mail</p><img src="https://example.org/seen" width="1">')).toBe(false);
  });
});

describe('a paste from Word', () => {
  const word = (level: number, mark: string, text: string) =>
    `<p class="MsoListParagraph" style="mso-list:l0 level${level} lfo1">` +
    `<span style="mso-list:Ignore">${mark}<span>&nbsp;</span></span>${text}</p>`;

  it('makes lists of its list lines, one inside the other', () => {
    const steps = [word(1, '1.', 'First'), word(2, '·', 'Detail'), word(1, '2.', 'Second')];
    expect(pasted(`<p class="MsoNormal">Steps</p>${steps.join('')}`)).toEqual([
      line(words('Steps')),
      {
        type: 'orderedList',
        content: [
          item(line(words('First')), {
            type: 'bulletList',
            content: [item(line(words('Detail')))],
          }),
          item(line(words('Second'))),
        ],
      },
    ]);
  });
});

describe('a pasted table', () => {
  const rowsOf = (html: string) =>
    pasted(html).flatMap((block) =>
      block.type === 'table'
        ? block.content.map(({ content }) =>
            content.map((cell) => JSON.stringify(cell).match(/"text":"([^"]*)"/)?.[1] ?? ''),
          )
        : [],
    );

  it('puts no empty line between the rows, with everything Excel writes around them', () => {
    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel">
<head><meta name=Generator content="Microsoft Excel 15"></head>
<body link=blue>
<table border=0 cellpadding=0 width=128>
<!--StartFragment-->
 <col width=64 span=2 style='width:48pt'>
 <tr height=20>
  <td class=xl65>One</td>
  <td>Two</td>
 </tr>
 <tr height=20>
  <td>Three</td>
  <td>Four</td>
 </tr>
 <tr height=20>
  <td>Five</td>
  <td>Six</td>
 </tr>
<!--EndFragment-->
</table>
</body></html>`;
    expect(rowsOf(html)).toEqual([
      ['One', 'Two'],
      ['Three', 'Four'],
      ['Five', 'Six'],
    ]);
  });

  it('puts no empty line between the lines of cells either, as Word writes them', () => {
    const cell = (text: string) => `\n  <td>\n  <p class=MsoNormal>${text}</p>\n  </td>`;
    const row = (a: string, b: string) => `\n <tr>${cell(a)}${cell(b)}\n </tr>`;
    const html = `<table>${row('One', 'Two')}${row('Three', 'Four')}\n</table>`;
    expect(rowsOf(html)).toEqual([
      ['One', 'Two'],
      ['Three', 'Four'],
    ]);
    expect(JSON.stringify(pasted(html)).match(/"type":"paragraph"/g)).toHaveLength(4);
  });

  it('is even, with an empty cell where one reached over more places', () => {
    const html = `<table><thead><tr><th colspan="2">Plan</th><th>Why</th></tr></thead><tbody>
      <tr><td rowspan="2">Before</td><td>Read</td><td>Know</td></tr>
      <tr><td>Ask</td><td>Hear</td></tr></tbody></table>`;
    expect(rowsOf(html)).toEqual([
      ['Plan', '', 'Why'],
      ['Before', 'Read', 'Know'],
      ['', 'Ask', 'Hear'],
    ]);
  });

  it('keeps the words of lists, headings and tables in a cell', () => {
    const html = `<table><tr><td><h2>Top</h2><ul><li>One</li></ul></td>
      <td><table><tr><td>In</td><td>side</td></tr></table></td></tr></table>`;
    const kept = JSON.stringify(pasted(html));
    for (const word of ['Top', 'One', 'In | side']) {
      expect(kept).toContain(word);
    }
  });

  it('becomes lines when it is larger than a page takes', () => {
    const row = `<tr>${'<td>x</td>'.repeat(13)}</tr>`;
    expect(pasted(`<table>${row}</table>`)).toEqual([line(words(Array(13).fill('x').join(' | ')))]);
  });

  it('unwraps a layout cell and keeps the heading, lines and link of a nested table', () => {
    const inner = '<h2>Welcome</h2><p>First</p><p><a href="https://example.org/">Next</a></p>';
    const table = (cell: string) => '<table><tr><td>' + cell + '</td></tr></table>';
    expect(pasted(table(table(inner)))).toEqual(pasted(inner));
    expect(pasted(table(inner))).toEqual(pasted(inner));
  });

  it('keeps lists, headings and links as paragraphs inside their own cell', () => {
    const cell =
      '<h3>Heading</h3><ul><li>First</li><li><a href="https://example.org/">Next</a></li></ul>';
    const html = `<table><tr><th>${cell}</th><th>B</th></tr><tr><td>C</td><td>D</td></tr></table>`;
    const blocks = pasted(html);
    expect(blocks).toHaveLength(1);
    expect(rowsOf(html)).toEqual([
      ['Heading', 'B'],
      ['C', 'D'],
    ]);
    expect(JSON.stringify(blocks)).toContain('First');
    expect(JSON.stringify(blocks)).toContain('https://example.org/');
  });

  it('keeps captions when flattening nested or oversized tables', () => {
    const caption = '<caption><a href="https://example.org/">Totals</a></caption>';
    const large = '<table>' + caption + '<tr>' + '<td>X</td>'.repeat(13) + '</tr></table>';
    for (const table of [large, '<table><tr><td>' + large + '</td></tr></table>']) {
      const kept = JSON.stringify(pasted(table));
      expect(kept).toContain('Totals');
      expect(kept).toContain('https://example.org/');
    }
  });

  it('retains rich links beyond either table limit', () => {
    const link = '<td><a href="https://example.org/">Next</a></td>';
    const wide = '<tr>' + link.repeat(13) + '</tr>';
    const tall = ('<tr>' + link + '</tr>').repeat(101);
    for (const rows of [wide, tall]) {
      const html = '<table>' + rows + '</table>';
      expect(JSON.stringify(pasted(html))).toContain('https://example.org/');
      expect(preparePaste(html).converted).toBe(true);
    }
  });

  it('comes from a spreadsheet with its rows, and with the look of its words', () => {
    // As Excel and Google Sheets write it: a cell holds words only, and the rows have line breaks.
    const html = `<table border="0" cellpadding="0"><colgroup><col width="64" span="2"></colgroup><tbody>
      <tr height="20"><td class="xl65">One</td><td><b>Two</b></td></tr>
      <tr height="20"><td>Three</td><td align="right">4</td></tr></tbody></table>`;
    expect(rowsOf(html)).toEqual([
      ['One', 'Two'],
      ['Three', '4'],
    ]);
    expect(JSON.stringify(pasted(html))).toContain('"marks":[{"type":"bold"}]');
  });
});

describe('what another program has colored', () => {
  const highlighted = (text: string) =>
    words(text, { type: 'highlight', attrs: { color: 'accent' } });

  it.each([
    ['Google Docs', '<span style="background-color:#ffff00">'],
    ['Google Docs, a soft one', '<span style="color:#ff0000;background-color:#fce5cd">'],
    ['Google Docs, the softest one', '<span style="background-color:#d0e0e3">'],
    ['Word', "<span style='background:yellow;mso-highlight:yellow'>"],
    ['a web page', '<mark>'],
  ])('keeps a highlight of %s, in the color of the page', (_from, open) => {
    const close = open.startsWith('<mark') ? '</mark>' : '</span>';
    expect(pasted(`<p>Wear ${open}gloves${close} here</p>`)).toEqual([
      line(words('Wear '), highlighted('gloves'), words(' here')),
    ]);
  });

  it.each(['rgb(255, 241, 229)', '#fbf0d9', '#334155'])(
    'ignores the page tint %s on a Chrome clipboard wrapper',
    (color) => {
      const style = `background-color: ${color}; display: inline !important; float: none`;
      expect(pasted(`<span style="${style}">Gloves</span>`)).toEqual([line(words('Gloves'))]);
    },
  );

  it('keeps a real highlight inside the clipboard wrapper', () => {
    const style = 'float: none; display: inline !important; background-color: #fff1e5';
    expect(pasted(`<span style="${style}">Wear <mark>gloves</mark></span>`)).toEqual([
      line(words('Wear '), highlighted('gloves')),
    ]);
  });

  it('keeps a colored span with ordinary inline display', () => {
    const style = 'background-color: #fce5cd; display: inline; float: none';
    expect(pasted(`<span style="${style}">Gloves</span>`)).toEqual([line(highlighted('Gloves'))]);
  });

  it.each(['transparent', 'rgba(0, 0, 0, 0)', '#ffffff', 'rgb(13, 17, 23)', '#f6f8fa'])(
    'takes %s behind words for the sheet they were on',
    (color) => {
      expect(pasted(`<p><span style="background-color:${color}">Gloves</span></p>`)).toEqual([
        line(words('Gloves')),
      ]);
    },
  );

  it.each([
    ['#cfe2f3', 'main'],
    ['#d9ead3', 'main'],
    ['#ead1dc', 'main'],
    ['#e5e7eb', 'gray'],
    ['#f3f3f3', 'gray'],
  ])('tells a soft color from a gray: a cell in %s is %s', (color, name) => {
    const [table] = pasted(
      `<table><tr><td style="background-color:${color}">A</td><td>B</td></tr>
       <tr><td>C</td><td>D</td></tr></table>`,
    );
    const row = table?.type === 'table' ? table.content[0] : undefined;
    expect(row?.content[0]?.attrs?.color).toBe(name);
  });

  it('keeps which cells were filled', () => {
    const [table] = pasted(
      `<table><tr><td style="background-color:#cfe2f3">A</td><td bgcolor="#d9d9d9">B</td></tr>
       <tr><td style="background-color:#ffffff">C</td><td>D</td></tr></table>`,
    );
    const colors = table?.type === 'table' ? table.content.map(({ content }) => content) : [];
    expect(colors.map((row) => row.map(({ attrs }) => attrs?.color))).toEqual([
      ['main', 'gray'],
      [undefined, undefined],
    ]);
  });
});

describe('a paste from anywhere', () => {
  it('leaves out scripts, pictures of other sites and addresses that do harm', () => {
    const html = `<script>alert(1)</script><p onclick="alert(1)">Safe
      <a href="javascript:alert(1)">words</a><img src="https://example.org/a.png" onerror="alert(1)"></p>
      <iframe src="https://example.org"></iframe>`;
    const kept = JSON.stringify(pasted(html));
    expect(kept).toContain('words');
    expect(kept).not.toMatch(/script|alert|image|iframe|onclick/);
  });

  it('brings up what is nested deeper than a page can hold', () => {
    const deep = (level: number): string =>
      `<ul><li><p>L${level}</p>${level < 8 ? deep(level + 1) : ''}</li></ul>`;
    const kept = JSON.stringify(pasted(deep(1)));
    for (const level of [1, 5, 6, 8]) {
      expect(kept).toContain(`"L${level}"`);
    }
  });
});
