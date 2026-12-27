import { describe, expect, it } from 'vitest';
import {
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_MODULE_ITEMS,
  SPREADSHEET_LIMITS,
} from '@open-lms/contracts';
import { readCourses } from '../read.js';

const HEAD = 'course,description,category,module,lesson,kind,address';
const utf8 = (text: string): Buffer => Buffer.from(text, 'utf8');
const csv = (...lines: string[]): Buffer => utf8([HEAD, ...lines].join('\n'));
const valuesOf = (bytes: Buffer) => readCourses(bytes).courses.map(({ value }) => value);
const faultsOf = (...lines: string[]) =>
  readCourses(csv(...lines)).faults.map(({ line, column, reason }) => [line, column, reason]);
const fileFaultOf = (bytes: Buffer): string | undefined => {
  try {
    readCourses(bytes);
    return undefined;
  } catch (err) {
    return (err as { details?: { path: string }[] }).details?.[0].path;
  }
};

const URL = 'https://example.org/a';
const many = (count: number, line: (at: number) => string): string[] =>
  Array.from({ length: count }, (_, at) => line(at));

const CAFE = {
  title: 'Café, bar',
  description: 'Grüße, "allez"',
  category: 'Köln',
  objectives: [],
  modules: [
    {
      title: 'Início',
      items: [{ type: 'coach', title: 'Übung', description: null, url: URL }],
    },
  ],
};
const TEXT = `${HEAD}\r\n"Café, bar","Grüße, ""allez""",Köln,Início,Übung,Coach,${URL}\r\n`;
const SEMICOLONS = `${HEAD.replaceAll(',', ';')}\r\nCafé, bar;"Grüße, ""allez""";Köln;Início;Übung;Coach;${URL}\r\n`;

describe('a file as Excel saves it', () => {
  it.each([
    ['UTF-8 with line ends of Windows', utf8(TEXT), 'utf-8'],
    ['UTF-8 with a mark', utf8(`\uFEFF${TEXT}`), 'utf-8'],
    ['semicolons', utf8(SEMICOLONS), 'utf-8'],
    ['semicolons and a line that says so', utf8(`sep=;\r\n${SEMICOLONS}`), 'utf-8'],
    ['Windows-1252 accents', Buffer.from(TEXT, 'latin1'), 'windows-1252'],
    ['UTF-16', Buffer.from(`\uFEFF${TEXT}`, 'utf16le'), 'utf-16'],
  ])('reads %s', (_what, bytes, encoding) => {
    expect(readCourses(bytes)).toMatchObject({ encoding, faults: [] });
    expect(valuesOf(bytes)).toEqual([CAFE]);
  });
});

describe('the columns', () => {
  it('are found in any order, and those it does not use are named', () => {
    const read = readCourses(utf8(`Address,Owner,Lesson title,Course title\n${URL},Ada,One,Fire`));
    expect(read.ignoredColumns).toEqual(['Owner']);
    expect(read.courses[0].value).toMatchObject({
      title: 'Fire',
      description: null,
      category: null,
      modules: [{ title: 'Module 1', items: [{ type: 'link', title: 'One' }] }],
    });
  });

  it.each([
    ['no address', 'course,lesson\nFire,One', 'file.columns'],
    ['a column named twice', `course,lesson,address,course\nA,One,${URL},B`, 'file.columns'],
    ['nothing', '', 'file.empty'],
    ['columns and no lesson', HEAD, 'file.empty'],
    ['a quote that stays open', `${HEAD}\n"Fire,,,,One,,${URL}`, 'file.quotes'],
    [
      'too many lines',
      [HEAD, ...many(SPREADSHEET_LIMITS.lines + 1, (at) => `C,,,,L${at},,${URL}`)].join('\n'),
      'file.lines',
    ],
  ])('refuses %s', (_what, text, path) => {
    expect(fileFaultOf(utf8(text))).toBe(path);
  });
});

describe('lines become courses', () => {
  const shapeOf = (...lines: string[]) =>
    valuesOf(csv(...lines)).map((course) => [
      course?.title,
      course?.modules.map(({ title, items }) => [title, items.map((item) => item.title)]),
    ]);

  it('puts the same title together, also on lines that are apart, in the order they come', () => {
    const lines = [
      `Fire,,,Start,One,,${URL}`,
      `Water,,,Start,Two,,${URL}`,
      ` fire ,,,End,Three,,${URL}`,
      `FIRE,,,start,Four,,${URL}`,
    ];
    expect(shapeOf(...lines)).toEqual([
      [
        'Fire',
        [
          ['Start', ['One', 'Four']],
          ['End', ['Three']],
        ],
      ],
      ['Water', [['Start', ['Two']]]],
    ]);
  });

  it('takes the description and the category from the first line that has them', () => {
    const lines = [
      `Fire,,,,One,,${URL}`,
      `Fire,How to leave,Safety,,Two,,${URL}`,
      `Fire,how to  leave,,,Three,,${URL}`,
    ];
    expect(valuesOf(csv(...lines))).toMatchObject([
      { description: 'How to leave', category: 'Safety' },
    ]);
  });

  it('keeps a cell that a spreadsheet would run as the text it is', () => {
    expect(shapeOf(`=1+1,,,+a,@b,,${URL}`)).toEqual([['=1+1', [['+a', ['@b']]]]]);
  });

  it.each([
    ['', 'link'],
    ['LINK', 'link'],
    ['Role-play', 'roleplay'],
    ['Assessment', 'assessment'],
    ['coach', 'coach'],
  ])('reads the kind "%s" as %s', (typed, type) => {
    const [course] = valuesOf(csv(`Fire,,,,One,${typed},${URL}`));
    expect(course?.modules[0].items[0].type).toBe(type);
  });
});

describe('what is wrong says its line and its column', () => {
  const long = 'x'.repeat(201);
  it.each([
    ['no course', [`,,,,One,,${URL}`], [2, 'course', 'missing']],
    ['no lesson', [`Fire,,,,,,${URL}`], [2, 'lesson', 'missing']],
    ['no address', ['Fire,,,,One,,'], [2, 'address', 'missing']],
    ['a long course title', [`${long},,,,One,,${URL}`], [2, 'course', 'too_long']],
    ['a long lesson title', [`Fire,,,,${long},,${URL}`], [2, 'lesson', 'too_long']],
    ['a long module title', [`Fire,,,${long},One,,${URL}`], [2, 'module', 'too_long']],
    ['a long category', [`Fire,,${long},,One,,${URL}`], [2, 'category', 'too_long']],
    [
      'a long description',
      [`Fire,${long.repeat(25)},,,One,,${URL}`],
      [2, 'description', 'too_long'],
    ],
    ['a long address', [`Fire,,,,One,,${URL}${long.repeat(11)}`], [2, 'address', 'too_long']],
    ['a title nobody can see', [`Fire,,,,\u200b,,${URL}`], [2, 'lesson', 'bad_characters']],
    ['a line break in a title', [`Fire,,,,"One\nTwo",,${URL}`], [2, 'lesson', 'bad_characters']],
    ['a video', [`Fire,,,,One,video,${URL}`], [2, 'kind', 'unknown_kind']],
    ['no real address', ['Fire,,,,One,,example'], [2, 'address', 'invalid_address']],
    ['a script', ['Fire,,,,One,,javascript:alert(1)'], [2, 'address', 'invalid_address']],
    ['http', ['Fire,,,,One,,http://example.org/a'], [2, 'address', 'not_https']],
    ['a comma without quotes', [`Fire,,,,One,,${URL},x`], [2, null, 'extra_cells']],
    [
      'two categories',
      [`Fire,,A,,One,,${URL}`, `Fire,,B,,Two,,${URL}`],
      [3, 'category', 'differs'],
    ],
    [
      'two descriptions',
      [`Fire,A,,,One,,${URL}`, `Fire,B,,,Two,,${URL}`],
      [3, 'description', 'differs'],
    ],
    [
      'a module on some lines only, once for the course',
      [`Fire,,,Start,One,,${URL}`, `Fire,,,,Two,,${URL}`, `Fire,,,,Three,,${URL}`],
      [3, 'module', 'module_on_some_lines'],
    ],
    [
      'too many modules',
      many(MAX_COURSE_MODULES + 1, (at) => `Fire,,,M${at},L${at},,${URL}`),
      [MAX_COURSE_MODULES + 2, 'module', 'too_many_modules'],
    ],
    [
      'too many lessons in a module',
      many(MAX_MODULE_ITEMS + 1, (at) => `Fire,,,M,L${at},,${URL}`),
      [MAX_MODULE_ITEMS + 2, 'module', 'too_many_in_module'],
    ],
    [
      'too many lessons in a course',
      many(MAX_COURSE_ITEMS + 1, (at) => `Fire,,,M${at % 3},L${at},,${URL}`),
      [MAX_COURSE_ITEMS + 2, 'lesson', 'too_many_lessons'],
    ],
    [
      'too many courses',
      many(SPREADSHEET_LIMITS.courses + 2, (at) => `C${at},,,,L,,${URL}`),
      [SPREADSHEET_LIMITS.courses + 2, 'course', 'too_many_courses'],
    ],
  ])('%s', (_what, lines, fault) => {
    expect(faultsOf(...lines)).toEqual([fault]);
  });

  it('names every fault, in the order of the file', () => {
    const lines = ['Water,,,,One,,', `Fire,,,,One,quiz,http://example.org`, 'Water,,,,,,'];
    expect(faultsOf(...lines)).toEqual([
      [2, 'address', 'missing'],
      [3, 'kind', 'unknown_kind'],
      [3, 'address', 'not_https'],
      [4, 'lesson', 'missing'],
      [4, 'address', 'missing'],
    ]);
  });

  it('names the faults of the lessons in a list that is too long as well', () => {
    const lines = many(MAX_MODULE_ITEMS + 1, (at) => `Fire,,,M,L${at},,${at === 0 ? '' : URL}`);
    expect(faultsOf(...lines)).toEqual([
      [2, 'address', 'missing'],
      [MAX_MODULE_ITEMS + 2, 'module', 'too_many_in_module'],
    ]);
  });

  it('says which line a different category is measured against', () => {
    const { faults } = readCourses(csv(`Fire,,A,,One,,${URL}`, `Fire,,B,,Two,,${URL}`));
    expect(faults[0].otherLine).toBe(2);
  });

  it('never repeats a cell', () => {
    const typed = '=cmd|1';
    const { faults } = readCourses(csv(`Fire,,,,One,${typed},${typed}`));
    expect(faults).toHaveLength(2);
    expect(JSON.stringify(faults)).not.toContain(typed);
  });
});
