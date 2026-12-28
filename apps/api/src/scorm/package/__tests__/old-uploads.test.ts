import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { type LogEntry } from '../../../http/request-context.js';
import { removeOldUploads } from '../old-uploads.js';

const HOUR_MS = 60 * 60 * 1000;

let parent: string;
let lines: LogEntry[];
beforeEach(async () => {
  parent = await mkdtemp(join(tmpdir(), 'old-uploads-test-'));
  lines = [];
});
afterEach(() => rm(parent, { recursive: true, force: true }));

const clear = () => removeOldUploads((line) => lines.push(line), parent);
const left = async () => (await readdir(parent)).toSorted();
const hoursAgo = (hours: number) => new Date(Date.now() - hours * HOUR_MS);

/** A folder that an upload began in, and its file, each last changed so many hours ago. */
async function upload(name: string, begun: number, grew?: number, file = 'package.zip') {
  const folder = join(parent, name);
  await mkdir(folder);
  if (grew !== undefined) {
    await writeFile(join(folder, file), 'zip');
    await utimes(join(folder, file), hoursAgo(grew), hoursAgo(grew));
  }
  await utimes(folder, hoursAgo(begun), hoursAgo(begun));
}

it('removes what an upload left there long ago, with its file or without', async () => {
  await upload('lms-upload-aaaaaa', 7, 7);
  await upload('lms-upload-bbbbbb', 7);

  await clear();

  expect(await left()).toEqual([]);
  expect(lines).toEqual([{ level: 'info', msg: 'old uploads removed', uploads: 2 }]);
});

it('leaves an upload that another API may still be working on', async () => {
  await upload('lms-upload-young', 2, 1);
  await upload('lms-upload-grows', 9, 0);
  await upload('lms-upload-empty', 5);

  await clear();

  expect(await left()).toEqual(['lms-upload-empty', 'lms-upload-grows', 'lms-upload-young']);
  expect(lines).toEqual([]);
});

it('leaves what is not an upload, however old', async () => {
  await upload('something-else', 90, 90);
  await writeFile(join(parent, 'lms-upload-file'), 'a file');
  await utimes(join(parent, 'lms-upload-file'), hoursAgo(90), hoursAgo(90));

  await clear();

  expect(await left()).toEqual(['lms-upload-file', 'something-else']);
});

it('goes on after a folder that holds something else, and names it', async () => {
  await upload('lms-upload-aaaaaa', 90, 90, 'notes.txt');
  await upload('lms-upload-bbbbbb', 90, 90);

  await clear();

  expect(await left()).toEqual(['lms-upload-aaaaaa']);
  expect(lines).toMatchObject([
    { level: 'warn', msg: 'old upload not removed', folder: 'lms-upload-aaaaaa' },
    { level: 'info', uploads: 1 },
  ]);
});

it('leaves even an old package.zip when the folder holds other files', async () => {
  const name = 'lms-upload-mixed';
  await upload(name, 90, 90);
  await writeFile(join(parent, name, 'notes.txt'), 'keep');

  await clear();

  expect((await readdir(join(parent, name))).toSorted()).toEqual(['notes.txt', 'package.zip']);
  expect(lines).toMatchObject([{ level: 'warn', folder: name }]);
});
