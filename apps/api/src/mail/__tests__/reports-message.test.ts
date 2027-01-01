import { expect, it } from 'vitest';
import { type ReportLetter } from '@open-lms/db';
import { type ToldReport } from '../../saved-reports/rows.js';
import { reportsMessage } from '../reports-message.js';

const links = { url: 'https://lms.test/admin/analytics' };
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
  const { subject, text, html } = reportsMessage(letter({ name: 'Team list', told }), links);
  expect(subject).toBe('Report: Team list');
  expect(text).toContain(
    'Team list\n2 lines\n\nAsha\nTeam: Sales\n\nLearner\nTeam: <b>Support</b> · Score: 7.5 points',
  );
  expect(html).toContain('Team: &lt;b&gt;Support&lt;/b&gt;');
  expect(html.match(/href="[^"]+"/g)).toEqual([`href="${links.url}"`]);
  for (const part of [text, html]) {
    expect(part).not.toContain('bo@example.test');
  }
});

it('has all reports in one email, and how many lines were left out', () => {
  const { subject, text } = reportsMessage(
    letter(
      { name: 'One', told: { ...told, total: 30 } },
      { name: 'Two', told: { ...told, lines: [], total: 0 } },
      { name: 'www.example.test', told: { ...told, lines: [], total: 0, gone: true } },
    ),
    links,
  );
  expect(subject).toBe('Your 3 reports');
  expect(text).toContain('One\n30 lines');
  expect(text).toContain('And 28 more lines');
  expect(text).toContain('Two\nNobody is in this report now.');
  expect(text).toContain('Your report\nThe team, group or course of this report is gone');
  expect(text).not.toContain('www.example.test');
});

it('names nobody when the report has no names', () => {
  const noNames = { ...told, fields: ['team' as const], lines: [['Sales']], total: 1 };
  const { text } = reportsMessage(letter({ name: 'Teams', told: noNames }), links);
  expect(text).toContain('Teams\n1 line\n\nTeam: Sales\n\n');
});
