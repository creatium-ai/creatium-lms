import { describe, expect, it } from 'vitest';
import { PackagesStatusResponse } from '../scorm.js';

describe('PackagesStatusResponse', () => {
  it('says whether packages can be uploaded, and nothing about where they play', () => {
    const told = { configured: false, origin: 'https://content.example.net' };
    expect(PackagesStatusResponse.parse(told)).toEqual({ configured: false });
  });
});
