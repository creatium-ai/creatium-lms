import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Readable, type Transform } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { type RawBody } from '../../../http/raw-body.js';
import { refusalOf } from './packages.js';
import { receiveUpload, type UploadRules } from '../receive.js';

const chunks = (count: number, size: number) =>
  Readable.from(Array.from({ length: count }, () => Buffer.alloc(size, 1)));

const bodyOf = (from: Readable, length?: number): RawBody => ({
  length,
  open: (via) => (via ? from.pipe(via) : from),
});

const upTo = (maxBytes: number, owner = 'a company') => ({ maxBytes, owner });

async function keep(from = chunks(1, 10), rules: Partial<UploadRules> = {}) {
  const upload = await receiveUpload(bodyOf(from), { ...upTo(100), ...rules });
  onTestFinished(upload.discard);
  return upload;
}

describe('receiving an upload', () => {
  it('writes the body to a file of its own and removes it on discard', async () => {
    const upload = await receiveUpload(
      bodyOf(Readable.from([Buffer.from('zip bytes')])),
      upTo(100),
    );
    expect(upload.bytes).toBe(9);
    expect((await readFile(upload.path)).toString()).toBe('zip bytes');
    await upload.discard();
    await expect(stat(upload.path)).rejects.toThrow();
  });

  it('refuses a fourth upload before reading it and counts each file until discarded', async () => {
    const first = await keep();
    await keep();
    const third = keep();
    const next = chunks(1, 10);
    const busy = { status: 429, code: 'too_many_requests' };
    await expect(keep(next)).rejects.toMatchObject(busy);
    expect(next.readableEnded).toBe(false);
    await third;

    const removing = first.discard();
    await expect(keep()).rejects.toMatchObject(busy);
    await Promise.all([removing, first.discard()]);
    await keep();
    await expect(keep()).rejects.toMatchObject(busy);
  });

  it('makes room again when the sender leaves or the upload runs over the limit', async () => {
    await keep();
    await keep();
    const open = () => new PassThrough().destroy(new Error('gone'));
    await expect(receiveUpload({ length: undefined, open }, upTo(100))).rejects.toThrow('gone');
    expect(await refusalOf(receiveUpload(bodyOf(chunks(2, 60)), upTo(100)))).toBe('too_large');
    await keep();
    await expect(keep()).rejects.toMatchObject({ code: 'too_many_requests' });
  });

  it('leaves a place for others when one company has as many as it may', async () => {
    const two = { mostOfOwner: 2 };
    const first = await keep(undefined, two);
    await keep(undefined, two);
    await expect(keep(undefined, two)).rejects.toMatchObject({ code: 'too_many_requests' });
    await keep(undefined, { ...two, owner: 'another company' });
    await first.discard();
    await keep(undefined, two);
  });

  it('gives up the place of an upload that sends nothing for a while', async () => {
    const quiet = new PassThrough();
    quiet.write('a');
    const waiting = keep(quiet, { maxIdleMs: 50 });
    await expect(waiting).rejects.toMatchObject({ code: 'validation_failed' });
    await keep();
    await keep();
    await keep();
  });

  it('stops waiting for an upload that never came through', async () => {
    let watched: Transform | undefined;
    const open = (via?: Transform) => {
      watched = via;
      return new PassThrough().destroy(new Error('gone'));
    };
    await expect(receiveUpload({ length: undefined, open }, upTo(100))).rejects.toThrow('gone');
    expect(watched?.destroyed).toBe(true);
  });

  it('takes a slow upload that goes on arriving', async () => {
    const slow = Readable.from(
      (async function* () {
        for (let at = 0; at < 6; at += 1) {
          await sleep(100);
          yield Buffer.from('a');
        }
      })(),
    );
    expect((await keep(slow, { maxIdleMs: 400 })).bytes).toBe(6);
  });

  it('refuses an upload that says it is too large, before reading it', async () => {
    const body = chunks(1, 10);
    expect(await refusalOf(receiveUpload(bodyOf(body, 101), upTo(100)))).toBe('too_large');
    expect(body.readableEnded).toBe(false);
  });

  it('stops an upload as soon as it passes the limit, whatever it declared', async () => {
    let given = 0;
    const endless = Readable.from(
      (function* () {
        for (;;) {
          given += 1000;
          yield Buffer.alloc(1000);
        }
      })(),
    );
    expect(await refusalOf(receiveUpload(bodyOf(endless, 5), upTo(10_000)))).toBe('too_large');
    expect(given).toBeLessThan(200_000);
  });

  it('says that there may be no room when the disk is full', async () => {
    const full = Object.assign(new Error('write'), { code: 'ENOSPC' });
    const open = () => new Readable({ read: (): void => undefined }).destroy(full);
    await expect(receiveUpload({ length: 5, open }, upTo(10))).rejects.toMatchObject({
      code: 'storage_unavailable',
    });
  });

  it('leaves no file behind when an upload is refused part way', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'lms-receive-test-'));
    vi.stubEnv('TMPDIR', folder).stubEnv('TEMP', folder).stubEnv('TMP', folder);
    try {
      const kept = await receiveUpload(bodyOf(chunks(1, 10)), upTo(100));
      expect(await readdir(folder)).toHaveLength(1);
      await kept.discard();
      expect(await refusalOf(receiveUpload(bodyOf(chunks(50, 1000)), upTo(10_000)))).toBe(
        'too_large',
      );
      expect(await readdir(folder)).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
      await rm(folder, { recursive: true, force: true });
    }
  });
});
