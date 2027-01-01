import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readImsManifest } from '../read.js';

const HANDBOOK = readFileSync(new URL('../__fixtures__/handbook.xml', import.meta.url), 'utf8');

function read(xml: string) {
  const result = readImsManifest(xml);
  if (!result.ok) {
    throw new Error(`expected it to be read: ${JSON.stringify(result.problems)}`);
  }
  return result;
}

function refused(xml: string): string[] {
  const result = readImsManifest(xml);
  return result.ok ? [] : result.problems.map(({ code }) => code);
}

describe('the manifest of an IMS content package', () => {
  it('is read without a word about what only SCORM has', () => {
    expect(read(HANDBOOK).warnings).toEqual([]);
  });

  it('gives the menu with the file of each page', () => {
    const [{ title, items }] = read(HANDBOOK).manifest.organizations;
    expect(title).toBe('Safety handbook');
    expect(items.map(({ title: name, launchHref }) => [name, launchHref])).toEqual([
      ['Start here', 'index.html'],
      ['Fire', null],
    ]);
    expect(items[1].children).toMatchObject([
      { title: 'Alarms', launchHref: 'fire/alarms.html?part=2', isVisible: true },
      { title: 'Exits', launchHref: 'fire/exits.html', isVisible: false },
    ]);
  });

  it('may leave out which standard it is', () => {
    const silent = HANDBOOK.replace(/<metadata>.*<\/metadata>/su, '');
    expect(read(silent).manifest.identifier).toBe('handbook');
  });

  it.each([
    ['SCORM by its schema', HANDBOOK.replace('IMS Content', 'ADL SCORM')],
    ['another standard', HANDBOOK.replace('IMS Content', 'IMS Common Cartridge')],
    [
      'SCORM by a namespace',
      HANDBOOK.replace(
        'xmlns:imsmd=',
        'xmlns:a="http://www.adlnet.org/xsd/adlcp_v1p3" xmlns:imsmd=',
      ),
    ],
    [
      'SCORM by the type of a resource',
      HANDBOOK.replace('type="webcontent"', 'type="webcontent" scormtype="sco"'),
    ],
  ])('is not read from %s', (_what, xml) => {
    expect(refused(xml)).toEqual(['not-ims-content']);
  });

  it('is refused with a page outside the package, or with none', () => {
    expect(refused(HANDBOOK.replace('href="index.html"', 'href="../../secret"'))).toContain(
      'unsafe-href',
    );
    expect(refused(HANDBOOK.replaceAll(/ identifierref="[^"]*"/gu, ''))).toContain(
      'no-launchable-item',
    );
  });

  it('leaves a page on the web out, and says so', () => {
    const web = HANDBOOK.replace('href="fire/alarms.html"', 'href="https://example.com/a.html"');
    const { manifest, warnings } = read(web);
    expect(manifest.organizations[0].items[1].children[0].launchHref).toBeNull();
    expect(warnings.map(({ code }) => code)).toEqual(['href-on-web', 'launch-on-web']);
  });
});
