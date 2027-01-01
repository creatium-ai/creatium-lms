import { describe, expect, it } from 'vitest';
import { refusalTexts, type Refusal } from '../refusals';

const about = (refusal: Partial<Refusal>): string[] =>
  refusalTexts({
    code: 'package_refused',
    problems: [],
    changesType: false,
    allSent: true,
    into: 'course',
    ...refusal,
  });

const KNOWN = [
  'not_a_zip',
  'too_large',
  'too_many_files',
  'too_large_unpacked',
  'file_too_large',
  'zip_bomb',
  'unsafe_path',
  'duplicate_path',
  'unsafe_file_type',
  'unsupported_entry',
  'no_manifest',
  'manifest_too_large',
  'manifest_invalid',
  'launch_file_missing',
  'scorm_version_unsupported',
  'multi_sco_unsupported',
  'multi_au_unsupported',
  'too_many_lessons',
  'too_many_modules',
  'no_sco',
];

describe('why a package was not added', () => {
  const general = about({ problems: ['something_new'] })[0];

  it.each(KNOWN)('has words of its own for %s', (problem) => {
    const said = about({ problems: [problem] });
    expect(said).toHaveLength(1);
    expect(said[0]).not.toBe(general);
    expect(said[0]).not.toContain('_');
  });

  it('names the library that is missing from an H5P file', () => {
    const missing = (folder: string) => about({ problems: [`h5p_library_missing/${folder}`] })[0];
    expect(missing('H5P.Question-1.5')).toMatch(/^It does not hold H5P\.Question 1\.5, which/);
    expect(missing('<b>')).toMatch(/^It does not hold everything it needs to play\./);
  });

  it('says a reason once, however many places it was found in', () => {
    const said = about({ problems: ['manifest_invalid', 'manifest_invalid', 'no_sco'] });
    expect(said).toHaveLength(2);
  });

  it('never shows a code it does not know, nor one that is a word of the language', () => {
    expect(about({ problems: ['constructor'] })).toEqual([general]);
    expect(about({ code: 'toString' })[0]).toMatch(/^Something went wrong/);
  });

  it('tells a course of another type from one that is being changed', () => {
    expect(about({ code: 'conflict', changesType: true })[0]).toMatch(/keeps its type/);
    expect(about({ code: 'conflict', changesType: false })[0]).toMatch(/Someone else/);
  });

  it('does not name a size when something in front of the LMS stopped the file', () => {
    expect(about({ code: 'over_limit' })[0]).toMatch(/Ask the person who runs it to raise/);
  });

  it('says who can help when there is no room for the file', () => {
    expect(about({ code: 'storage_unavailable' })[0]).toMatch(/may be full: ask an admin/);
    expect(about({ code: 'too_many_requests' })[0]).toMatch(/Other packages are being uploaded/);
  });

  it('says it may have worked when the answer was lost after the last byte', () => {
    expect(about({ code: 'unreachable', allSent: true })[0]).toMatch(/may be in the course/);
    expect(about({ code: 'unreachable', allSent: false })[0]).toMatch(/Check your connection/);
  });

  it('says where a package with several lessons can go', () => {
    const problems = ['multi_sco_unsupported'];
    expect(about({ problems })[0]).toMatch(/Add it to a module of a course/);
    expect(about({ problems, into: 'item' })[0]).toMatch(/then remove the lesson it replaces/);
  });

  it('speaks of the place it was sent to', () => {
    expect(about({ code: 'not_found', into: 'module' })[0]).toMatch(/^This module/);
    expect(about({ code: 'not_found', into: 'item' })[0]).toMatch(/^This lesson/);
    expect(about({ code: 'module_full', into: 'module' })[0]).toMatch(/a module holds up to 100/);
    expect(about({ code: 'course_full', into: 'module' })[0]).toMatch(/a course holds up to 200/);
    expect(about({ code: 'conflict', changesType: true, into: 'item' })[0]).toMatch(/new lesson/);
    expect(about({ code: 'conflict', changesType: false, into: 'module' })[0]).toMatch(/Someone/);
  });
});
