import { Buffer, isUtf8 } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const create = { flag: 'wx', mode: 0o600 };

function read(file) {
  try {
    return readFileSync(file);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }
}

function parse(bytes) {
  if (bytes && isUtf8(bytes)) {
    try {
      return JSON.parse(bytes.toString());
    } catch {
      return undefined;
    }
  }
}

function replace(file, json, previous) {
  const bytes = Buffer.from(json);
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temp, bytes, create);
    if (!isDeepStrictEqual(read(file), previous)) {
      throw new Error('Settings changed on disk');
    }
    renameSync(temp, file);
    return bytes;
  } finally {
    rmSync(temp, { force: true });
  }
}

export function openSettings(file, clean) {
  let data = clean();
  if (!file) {
    return { data, save() {} };
  }
  try {
    let previous = read(file);
    const parsed = parse(previous);
    data = clean(parsed);
    let saved = JSON.stringify(data);
    const recovered = Boolean(previous && !isDeepStrictEqual(parsed, JSON.parse(saved)));
    if (recovered) {
      // Keep the original bytes before publishing the recovered settings.
      writeFileSync(file + '.damaged-' + randomUUID(), previous, create);
      previous = replace(file, saved, previous);
    }
    return {
      data,
      recovered,
      save(value) {
        const json = JSON.stringify(value);
        if (json !== saved || !previous) {
          previous = replace(file, json, previous);
          saved = json;
        }
      },
    };
  } catch (error) {
    // An unreadable file or a failed backup must never become a fresh profile.
    return {
      data,
      save() {
        throw error;
      },
    };
  }
}
