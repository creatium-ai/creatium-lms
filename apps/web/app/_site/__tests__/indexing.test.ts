// @vitest-environment node
import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as robots } from '../../robots.txt/route';
import { GET as sitemap } from '../../sitemap.xml/route';
import { hideFromSearch } from '../indexing';

const tagOf = (path: string): string | null =>
  hideFromSearch(
    new NextRequest(`https://learn.example.org${path}`),
    NextResponse.next(),
  ).headers.get('x-robots-tag');

afterEach(() => vi.unstubAllEnvs());

describe('with the front page on', () => {
  beforeEach(() => {
    vi.stubEnv('LMS_FRONT_PAGE', 'true');
    vi.stubEnv('LMS_WEB_URL', 'https://test.example.org');
  });

  it.each(['/', '/docs', '/docs/railway', '/llms.txt'])('leaves %s to search engines', (path) =>
    expect(tagOf(path)).toBeNull(),
  );

  it.each([
    '/north-school',
    '/docs-school',
    '/admin',
    '/assets/unknown',
    '/sign-up',
    '/sign-in',
    '/learner',
    '/invite/abc',
    '/courses/1',
  ])('keeps %s out of search engines', (path) => expect(tagOf(path)).toBe('noindex'));

  it('names only the address from the settings', async () => {
    expect(await robots().text()).toContain('Sitemap: https://test.example.org/sitemap.xml');
    const xml = await sitemap().text();
    const places = xml.match(/<loc>[^<]*/g);
    expect(places).toContain('<loc>https://test.example.org/docs/railway');
    expect(places?.every((loc) => loc.startsWith('<loc>https://test.example.org/'))).toBe(true);
  });
});

describe('with it off', () => {
  it('changes nothing', () => {
    expect(tagOf('/north-school')).toBeNull();
    expect(() => robots()).toThrow(/404/);
    expect(() => sitemap()).toThrow(/404/);
  });
});
