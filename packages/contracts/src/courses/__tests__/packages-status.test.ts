import { describe, expect, it } from 'vitest';
import { PackagesStatusResponse } from '../scorm.js';

describe('PackagesStatusResponse', () => {
  it('says whether packages can be uploaded, and nothing about where they play', () => {
    const told = { configured: false, origin: 'https://content.example.net' };
    expect(PackagesStatusResponse.parse(told)).toEqual({ configured: false });
  });

  it('may leave out the library, as a server of an earlier version does', () => {
    expect(PackagesStatusResponse.parse({ configured: true })).toEqual({ configured: true });
    const both = { configured: true, library: true };
    expect(PackagesStatusResponse.parse(both)).toEqual(both);
  });
});
