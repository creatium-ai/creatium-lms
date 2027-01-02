import { expect, it } from 'vitest';
import { type ReportLetter } from '@open-lms/db';
import { type ToldReport } from '../../saved-reports/rows.js';
import { reportsMessage } from '../reports-message.js';

const links = {
  url: 'https://lms.test/admin/analytics',
  reportUrl: (id: string) => `https://lms.test/reports/${id}?a&b`,
};
const told: ToldReport = {
  fields: ['name', 'team', 'score'],
  lines: [
    ['Asha', 'Sales', null],
    ['bo@example.test', '<b>Support</b>', '7.5 points'],
  ],
  total: 2,
  gone: false,
};
const letter = (...reports: ReportLetter<ToldReport>['reports']): ReportLetter<ToldReport> => ({
  ...{ to: 'kim@example.test', name: 'Kim', company: { name: 'Acme', slug: null } },
  reports,
});

it('says each line with its columns, leaves out what is empty and gives no email address', () => {
  const { subject, text, html } = reportsMessage(
    letter({ id: '1', name: 'Team list', told }),
    links,
  );
  expect(subject).toBe('Report: Team list');
  expect(text).toContain(
    'Team list\nhttps://lms.test/reports/1?a&b\n2 lines\n\nAsha\nTeam: Sales\n\nLearner\nTeam: <b>Support</b> · Score: 7.5 points',
  );
  expect(html).toContain('Team: &lt;b&gt;Support&lt;/b&gt;');
  expect(html.match(/href="[^"]+"/g)).toEqual(
    Array(2).fill('href="https://lms.test/reports/1?a&amp;b"'),
  );
  for (const part of [text, html]) {
    expect(part).not.toContain('bo@example.test');
  }
});

it('has all reports in one email, and how many lines were left out', () => {
  const { subject, text } = reportsMessage(
    letter(
      { id: '1', name: 'One', told: { ...told, total: 30 } },
      { id: '2', name: 'Two', told: { ...told, lines: [], total: 0 } },
      { id: '3', name: 'www.example.test', told: { ...told, lines: [], total: 0, gone: true } },
    ),
    links,
  );
  expect(subject).toBe('Your 3 reports');
  expect(text).toContain('One\nhttps://lms.test/reports/1?a&b\n30 lines');
  expect(text).toContain('And 28 more lines');
  expect(text).toContain('Two\nhttps://lms.test/reports/2?a&b\nNobody is in this report now.');
  expect(text).toContain(
    'Your report\nhttps://lms.test/reports/3?a&b\nThe team, group or course of this report is gone',
  );
  expect(text).toContain(`Open Analytics:\n${links.url}`);
  expect(text).not.toContain('www.example.test');
});

it('says titles as plain text, and every number as it is', () => {
  const score = 'https://a.test/b: 85.5%, passed; www.c.test: 7.5 points; Quiz 1.2: 40% so far';
  const scores = { ...told, fields: ['score' as const], lines: [[score]], total: 1 };
  const { text, html } = reportsMessage(letter({ id: '1', name: 'Scores', told: scores }), links);
  for (const part of [text, html]) {
    expect(part).toContain('85.5%, passed; … 7.5 points; Quiz 1.2: 40% so far');
    expect(part).not.toMatch(/a\.test|c\.test/);
  }
});

it('names nobody when the report has no names', () => {
  const noNames = { ...told, fields: ['team' as const], lines: [['Sales']], total: 1 };
  const { text } = reportsMessage(letter({ id: '1', name: 'Teams', told: noNames }), links);
  expect(text).toContain('https://lms.test/reports/1?a&b\n1 line\n\nTeam: Sales\n\n');
});
