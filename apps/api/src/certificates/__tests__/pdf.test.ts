import { readFileSync } from 'node:fs';
import type { CertificateRecord } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { runs } from '../face.js';
import { certificatePdf } from '../pdf.js';
import { tokens } from '../theme.js';

const now = new Date('2026-12-01T00:00:00Z');
const record: CertificateRecord = {
  company: 'Northwind Academy',
  course: 'Leading customer conversations',
  shared: false,
  withdrawn: false,
  award: {
    organisationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    courseId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    recipient: 'Amelia Rose',
    completedAt: '2026-03-28T23:30:00Z',
    expiresOn: '2027-03-28',
  },
};

describe('local certificate PDF', () => {
  it('keeps server colors and type in sync with Maker', () => {
    const path = new URL(
      '../../../../../packages/maker-ui/src/theme/tokens/maker-tokens.json',
      import.meta.url,
    );
    const maker = JSON.parse(readFileSync(path, 'utf8'));
    expect(tokens.text).toEqual(maker.text);
    expect(tokens.surface).toEqual({
      action: maker.surface.action,
      white: maker.surface.actionSecondary,
    });
    expect(tokens.gold).toEqual(maker.gold);
    expect(tokens.space).toEqual(maker.space);
    expect(tokens.controlHeight).toEqual(maker.controlHeight);
    expect(tokens.borderWidth).toEqual(maker.borderWidth);
    expect(tokens.weight).toEqual(maker.fontWeight);
    for (const [role, size] of Object.entries(tokens.type)) {
      expect(size).toBe(maker.typography[role].fontSize);
    }
  });

  it('renders privately without browser, identifiers or external links', async () => {
    const pdf = await certificatePdf(record, now);
    const bytes = pdf?.toString('latin1');
    expect(bytes).toMatch(/^%PDF-/);
    expect(bytes).toContain('/FontFile');
    expect(bytes).toContain('/StructTreeRoot');
    expect(bytes).toContain('/Marked true');
    expect(bytes).toContain('/S /H1');
    expect(bytes).toContain('/ActualText (Amelia Rose)');
    for (const text of [
      record.award.userId,
      record.award.courseId,
      record.award.organisationId,
      '/URI',
      '/JavaScript',
    ]) {
      expect(bytes).not.toContain(text);
    }
  });
  it.each(['आशा जोशी', 'ريم علي', '王小明', 'Sofía García', 'Νίκη', 'Мария'])(
    'keeps %s on one printable page',
    async (recipient) => {
      const pdf = await certificatePdf(
        { ...record, award: { ...record.award, recipient, expiresOn: null } },
        now,
      );
      expect(pdf?.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    },
  );
  it('keeps a right-to-left name in logical order for font shaping', () => {
    const parts = runs('ريم علي', 500);
    expect(parts).toHaveLength(1);
    expect(parts[0].text).toBe('ريم علي');
    expect(parts[0].file).toContain('arabic');
  });
  it('renders the maximum labels on one page', async () => {
    const long = {
      ...record,
      company: 'W'.repeat(180),
      course: 'W'.repeat(200),
      award: { ...record.award, recipient: 'W'.repeat(200) },
    };
    const pdf = await certificatePdf(long, now);
    expect(pdf?.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  });
  it('includes a locally supplied logo and never requests an address', async () => {
    const logo = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aZkAAAAASUVORK5CYII=',
      'base64',
    );
    const pdf = await certificatePdf(record, now, { logo, primary: tokens.surface.action });
    expect(pdf?.toString('latin1')).toContain('/Image');
  });
  it.each([
    { ...record, withdrawn: true },
    { ...record, company: 'person＠example.test' },
    { ...record, course: 'person@example.test' },
    { ...record, award: { ...record.award, expiresOn: '2026-05-01' } },
    { ...record, award: { ...record.award, completedAt: '2027-01-31T00:00:00Z' } },
  ])('refuses withdrawn, expired, future or identifying records', async (input) => {
    await expect(certificatePdf(input, now)).resolves.toBeNull();
  });
});
