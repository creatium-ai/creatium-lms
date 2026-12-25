import { PageDocInput } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { cleanPaste, losesPictures } from '../paste';

/** What is kept of something that was pasted, by the real editor. */
function pasted(html: string) {
  const editor = new Editor({ extensions: EXTENSIONS, content: cleanPaste(html) });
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

describe('a paste of a table', () => {
  it('makes one line of each row of a spreadsheet', () => {
    // As Excel and Google Sheets write it: a cell holds words only, and the rows have line breaks.
    const html = `<table border="0" cellpadding="0"><colgroup><col width="64" span="3"></colgroup><tbody>
      <tr height="20"><td class="xl65">One</td><td><b>Two</b></td><td></td></tr>
      <tr height="20"><td> </td><td></td><td></td></tr>
      <tr height="20"><td>Three</td><td></td><td align="right">4</td></tr>
      </tbody></table>`;
    expect(pasted(html)).toEqual([
      line(words('One | '), words('Two', { type: 'bold' })),
      line(words('Three | 4')),
    ]);
  });

  it('keeps the lines that cells have of their own', () => {
    const cell = (text: string) => `<td><p class="MsoNormal">${text}</p></td>`;
    const html = `<table><tr>${cell('One')}${cell('Two')}</tr></table>`;
    expect(pasted(html)).toEqual([line(words('One')), line(words('Two'))]);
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
