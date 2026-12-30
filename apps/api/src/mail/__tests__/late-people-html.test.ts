import { expect, it } from 'vitest';
import { latePeopleTable } from '../late-people-html.js';
import { MAIL_THEME } from '../theme.js';

const priya = {
  name: 'Priya Nair',
  courses: [
    { title: 'Fire safety basics', late: '34 days' },
    { title: 'Lifting safely', late: '31 days' },
    { title: 'And 2 more courses' },
  ],
};
const tom = { name: 'Tom Okafor', courses: [{ title: 'Lifting safely', late: '33 days' }] };

/** The cells of each row, without their styles. */
const rowsOf = (html: string) =>
  [...html.matchAll(/<tr>(.*?)<\/tr>/gs)].map(([, row]) =>
    [...row.matchAll(/<(t[hd])([^>]*)>(.*?)<\/\1>/gs)].map(([, tag, attributes, words]) => {
      const kept = attributes.match(/(?:scope|rowspan|colspan)="\w+"/g) ?? [];
      return [tag, ...kept, words].join(' ');
    }),
  );

it('names each column and each person in a header cell, and leaves no cell empty', () => {
  expect(rowsOf(latePeopleTable([priya, tom]))).toEqual([
    ['th scope="col" Person', 'th scope="col" Course', 'th scope="col" Late'],
    ['th scope="row" rowspan="3" Priya Nair', 'td Fire safety basics', 'td 34&nbsp;days'],
    ['td Lifting safely', 'td 31&nbsp;days'],
    ['td colspan="2" And 2 more courses'],
    ['th scope="row" Tom Okafor', 'td Lifting safely', 'td 33&nbsp;days'],
  ]);
});

it('is a table for data, not for layout, that fills the column with set widths', () => {
  const html = latePeopleTable([priya]);
  expect(html).toMatch(/^<table width="100%"[^>]*table-layout:fixed/);
  expect(html).not.toContain('role=');
  expect(html.match(/ width="\w+%?"/g)).toEqual([' width="100%"', ' width="30%"', ' width="76"']);
});

it('sets the type and color on every cell, with a class for dark mode', () => {
  const cells = latePeopleTable([priya, tom]).match(/<t[hd][ >][^>]*/g) ?? [];
  expect(cells).toHaveLength(12);
  for (const cell of cells) {
    expect(cell).toMatch(/class="(ink|muted)( hairline)?"/);
    expect(cell).toContain('font-family:');
    const color = cell.includes('class="ink') ? MAIL_THEME.ink : MAIL_THEME.muted;
    expect(cell).toContain(`color:${color};`);
    // The line above a person changes its color in the dark too.
    expect(cell.includes('border-top:')).toBe(cell.includes('hairline'));
  }
  expect(cells.filter((cell) => cell.includes('hairline'))).toHaveLength(6);
});

it('lets long names and titles break anywhere, but not the days', () => {
  const [name, title, late] =
    latePeopleTable([tom])
      .split('<tbody>')[1]
      .match(/<t[hd][ >][^>]*/g) ?? [];
  expect(name).toContain('overflow-wrap:anywhere;word-break:break-word');
  expect(title).toContain('overflow-wrap:anywhere;word-break:break-word');
  expect(late).not.toMatch(/overflow-wrap|word-break/);
});

it('keeps the number and its unit together in "Less than 1 day"', () => {
  const courses = [{ title: 'Art', late: 'Less than 1 day' }];
  expect(latePeopleTable([{ name: 'Jo', courses }])).toContain('>Less than 1&nbsp;day</td>');
});

it('escapes everything it is given', () => {
  const courses = [{ title: '<i>"A" & B</i>', late: '<2 days' }, { title: '<b>more</b>' }];
  const html = latePeopleTable([{ name: '</th><script>', courses }]);
  expect(html).toContain('>&lt;/th&gt;&lt;script&gt;</th>');
  expect(html).toContain('>&lt;i&gt;&quot;A&quot; &amp; B&lt;/i&gt;</td>');
  expect(html).toContain('>&lt;2&nbsp;days</td>');
  expect(html).toContain('>&lt;b&gt;more&lt;/b&gt;</td>');
});
