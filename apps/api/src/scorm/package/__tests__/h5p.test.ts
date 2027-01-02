import { describe, expect, it } from 'vitest';
import {
  ASKS,
  content,
  described,
  library,
  quizEntries,
  SAYS_NOTHING,
} from '../../h5p/__tests__/h5p-files.js';
import { imported } from './importing.js';
import { refusalOf, validEntries } from './packages.js';
import { type ZipEntrySpec } from './zip-builder.js';

const versionOf = async (entries: ZipEntrySpec[]) =>
  (await imported(entries)).launch.settings.scormVersion;

describe('an .h5p file', () => {
  it('is one lesson with the title of its content', async () => {
    const { launch, files } = await imported(quizEntries());
    expect(launch).toMatchObject({
      title: 'Fire safety quiz',
      launchHref: 'h5p.json',
      settings: { scormVersion: 'h5p' },
    });
    expect(files).toHaveLength(4);
  });

  it('takes versions written as text, and a file without a title', async () => {
    const needed = { machineName: 'H5P.Quiz', majorVersion: '1', minorVersion: '0' };
    const data = JSON.stringify({ mainLibrary: 'H5P.Quiz', preloadedDependencies: [needed] });
    const { launch } = await imported([{ name: 'h5p.json', data }, ...quizEntries().slice(1)]);
    expect(launch.title).toBe('Interactive content');
  });

  it('stays SCORM when it has the manifest of SCORM too', async () => {
    expect(await versionOf([...validEntries(), described('H5P.Quiz')])).toBe('1.2');
  });

  it('is silent when no script of it says that somebody is done', async () => {
    expect(await versionOf(quizEntries(SAYS_NOTHING))).toBe('h5p_silent');
    expect(await versionOf(quizEntries("button.className = 'completed';"))).toBe('h5p_silent');
  });

  it('is heard from parts inside it, when it only passes them on', async () => {
    const column = (part: string) => [
      described('H5P.Column'),
      content({ content: [{ library: `${part} 1.0` }] }),
      ...library('H5P.Column', ASKS),
      ...library('H5P.Quiz', ASKS),
      ...library('H5P.Text', SAYS_NOTHING),
    ];
    expect(await versionOf(column('H5P.Quiz'))).toBe('h5p');
    expect(await versionOf(column('H5P.Text'))).toBe('h5p_silent');
    expect(await versionOf(column('H5P.Column'))).toBe('h5p_silent');
  });

  it.each<[string, ZipEntrySpec[], string]>([
    ['a web page', [...quizEntries(), { name: 'content/a.html', data: '' }], 'h5p_file_type'],
    ['a program', [...quizEntries(), { name: 'H5P.Quiz-1.0/a.exe', data: '' }], 'h5p_file_type'],
    ['a way out of its folder', [...quizEntries(), { name: '../a.js', data: '' }], 'unsafe_path'],
    ['no library', quizEntries().slice(0, 2), 'h5p_library_missing'],
    ['no content', [described('H5P.Quiz'), ...library('H5P.Quiz', ASKS)], 'launch_file_missing'],
    ['a library that is a path', [described('../x'), content()], 'manifest_invalid'],
    ['an h5p.json that is no JSON', [{ name: 'h5p.json', data: '{' }], 'manifest_invalid'],
  ])('is refused for %s', async (_what, entries, problem) => {
    expect(await refusalOf(imported(entries))).toBe(problem);
  });

  it('holds what its libraries need in turn, also when two need each other', async () => {
    const uses = (...last: ZipEntrySpec[]) => [
      ...[described('H5P.Quiz'), content()],
      ...library('H5P.Quiz', ASKS, 'H5P.Question'),
      ...library('H5P.Question', SAYS_NOTHING, 'H5P.Quiz', 'H5P.Button'),
      ...last,
    ];
    expect(await versionOf(uses(...library('H5P.Button', SAYS_NOTHING)))).toBe('h5p');
    await expect(imported(uses())).rejects.toMatchObject({
      problems: [{ code: 'h5p_library_missing', path: 'H5P.Button-1.0' }],
    });
  });

  it('may hold hidden files and a license, which are never shown', async () => {
    const extra = [
      { name: 'H5P.Quiz-1.0/LICENSE', data: 'MIT' },
      { name: 'H5P.Quiz-1.0/.travis.yml', data: '' },
    ];
    expect(await versionOf([...quizEntries(), ...extra])).toBe('h5p');
  });
});
