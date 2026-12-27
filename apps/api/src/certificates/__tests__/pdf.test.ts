import type { CertificateRecord } from '@open-lms/contracts';
import { chromium } from 'playwright-core';
import { describe, expect, it, vi } from 'vitest';
import { certificatePdf } from '../pdf.js';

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

function printer() {
  const page = {
    emulateMedia: vi.fn(),
    setContent: vi.fn(),
    evaluate: vi.fn().mockResolvedValue(true),
    pdf: vi.fn().mockResolvedValue(Buffer.from('%PDF-1.7')),
    close: vi.fn(),
  };
  const browser = { newPage: vi.fn().mockResolvedValue(page) };
  return { browser, page };
}

describe('local certificate PDF', () => {
  it('prints a private certificate offline with no account identifiers or lookup links', async () => {
    const { browser, page } = printer();
    expect(await certificatePdf(browser, record, now)).toEqual(Buffer.from('%PDF-1.7'));
    expect(browser.newPage).toHaveBeenCalledWith(
      expect.objectContaining({ offline: true, javaScriptEnabled: false, serviceWorkers: 'block' }),
    );
    const markup = page.setContent.mock.calls[0][0];
    for (const text of [
      record.company,
      record.course,
      record.award.recipient,
      '28 March 2026',
      '28 March 2027',
    ]) {
      expect(markup).toContain(text);
    }
    expect(markup).not.toMatch(/https?:|href=|src=|@example/);
    for (const id of [record.award.userId, record.award.organisationId, record.award.courseId]) {
      expect(markup).not.toContain(id);
    }
    expect(page.pdf).toHaveBeenCalledWith({
      preferCSSPageSize: true,
      printBackground: true,
      tagged: true,
    });
    expect(page.close).toHaveBeenCalledOnce();
  });

  it('prints permanent awards, escaping every supplied name', async () => {
    const { browser, page } = printer();
    const unusual = {
      ...record,
      company: 'Education & Training',
      course: '<img src=x>',
      award: { ...record.award, recipient: '李 <script>Jane', expiresOn: null },
    };
    await certificatePdf(browser, unusual, now);
    const markup = page.setContent.mock.calls[0][0];
    expect(markup).toContain('Education &amp; Training');
    expect(markup).toContain('李 &lt;script&gt;Jane');
    expect(markup).toContain('&lt;img src=x&gt;');
    expect(markup).toContain('Never');
    expect(markup).not.toMatch(/<img|<script/);
  });

  it.each([
    [record, new Date('2026-03-28T23:29:59Z')],
    [record, new Date('2027-03-28T00:00:00Z')],
    [{ ...record, withdrawn: true }, now],
    [{ ...record, company: 'name@example.org' }, now],
    [{ ...record, course: 'name＠example.org' }, now],
    [{ ...record, course: '' }, now],
  ] as const)('refuses ineligible records before opening a page', async (award, at) => {
    const { browser } = printer();
    expect(await certificatePdf(browser, award, at)).toBeNull();
    expect(browser.newPage).not.toHaveBeenCalled();
  });

  it('never silently clips a certificate', async () => {
    const { browser, page } = printer();
    page.evaluate.mockResolvedValue(false);
    await expect(certificatePdf(browser, record, now)).rejects.toThrow('one page');
    expect(page.pdf).not.toHaveBeenCalled();
    expect(page.close).toHaveBeenCalledOnce();
  });

  it.each(['setContent', 'evaluate', 'pdf'] as const)(
    'closes after a failure in %s',
    async (step) => {
      const { browser, page } = printer();
      page[step].mockRejectedValue(new Error('print failed'));
      await expect(certificatePdf(browser, record, now)).rejects.toThrow('print failed');
      expect(page.close).toHaveBeenCalledOnce();
    },
  );
});

// A server or developer can provide a local Chromium executable. Never download one for this test.
const executablePath = process.env.LMS_TEST_CHROMIUM;
it.runIf(executablePath)('prints one A4 page in local Chromium even with long names', async () => {
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const long = {
      ...record,
      company: 'W'.repeat(180),
      course: 'W'.repeat(200),
      award: { ...record.award, recipient: 'W'.repeat(200) },
    };
    const pdf = await certificatePdf(browser, long, now);
    const content = pdf?.toString('latin1');
    expect(content).toMatch(/^%PDF-/);
    expect(content?.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    expect(browser.contexts()).toHaveLength(0);
  } finally {
    await browser.close();
  }
});
