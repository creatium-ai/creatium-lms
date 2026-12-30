import { describe, expect, it } from 'vitest';
import { mayRetry, refusalText } from '../refusals';
import { titleFrom } from '../useFileUpload';

describe('why a file was not taken', () => {
  it.each([
    ['unsupported_file', /not a PDF, \.docx or \.pptx/, false],
    ['payload_too_large', /larger than this LMS takes/, false],
    ['company_storage_limit', /no room/, true],
    ['storage_unavailable', /no room/, true],
    ['unreachable', /connection was lost/, true],
    ['validation_failed', /Rename it/, false],
    ['interrupted', /connection was lost/, true],
    ['lost_after', /No clear answer came back.*may keep it for a day/, true],
    ['upload_in_progress', /still being checked/, true],
    ['upload_selection_changed', /Choose the file again/, false],
    ['conflict', /our side/, true],
    ['a_new_code', /our side/, true],
    ['constructor', /our side/, true],
  ])('%s is said in one line, and can be tried again only when that helps', (code, text, retry) => {
    expect(refusalText({ code })).toMatch(text);
    expect(mayRetry({ code })).toBe(retry);
  });

  it('says how much the company may keep where that is known', () => {
    expect(refusalText({ code: 'company_storage_limit', limit: 5 })).toMatch(/5/);
  });
});

it.each([
  ['Price list.2027.pdf', 'Price list.2027'],
  ['notes', 'notes'],
  [`${'a'.repeat(300)}.pdf`, 'a'.repeat(200)],
])('calls a lesson from %s by its name without the type', (fileName, title) => {
  expect(titleFrom(fileName)).toBe(title);
});
