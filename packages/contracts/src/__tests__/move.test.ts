import { describe, expect, it } from 'vitest';
import { MoveFileQuery } from '../move.js';

const id = '3f1c7a52-9d0e-4b8a-8c11-2a5b6c7d8e9f';
const takes = (query: unknown) => MoveFileQuery.safeParse(query).success;

describe('which file a new LMS asks for', () => {
  it('is a video, a lesson file, or a file of a package', () => {
    expect(takes({ of: 'video', id })).toBe(true);
    expect(takes({ of: 'file', id })).toBe(true);
    expect(takes({ of: 'scorm', id, path: 'index.html' })).toBe(true);
    expect(takes({ of: 'cmi5', id, path: 'cmi5.xml' })).toBe(true);
  });

  it('is refused before the database sees what it would throw at', () => {
    expect(takes({ of: 'video', id: 'not-an-id' })).toBe(false);
    expect(takes({ of: 'scorm', id: `${id}'`, path: 'a' })).toBe(false);
    expect(takes({ of: 'scorm', id, path: 'a\0b' })).toBe(false);
  });

  it('is never a place in storage, nor a file of something else', () => {
    expect(takes({ of: 'video', id, key: 'videos/other/one' })).toBe(false);
    expect(takes({ of: 'scorm', id })).toBe(false);
    expect(takes({ of: 'backup', id, path: 'a' })).toBe(false);
  });
});
