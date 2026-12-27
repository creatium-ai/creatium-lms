import { certificateDetails, Title, type CertificateRecord } from '@open-lms/contracts';
import type { Browser } from 'playwright-core';
import { certificateDocument } from './document.js';

const A4_LANDSCAPE = { width: 1122, height: 793 };

function printable(label: string): boolean {
  return Title.safeParse(label).success && !label.normalize('NFKC').includes('@');
}

function eligible(record: CertificateRecord, now: Date): boolean {
  return (
    record.withdrawn === false &&
    Date.parse(record.award.completedAt) <= now.getTime() &&
    printable(record.company) &&
    printable(record.course)
  );
}

/** Measure in print mode so even a long name or course title is printed in full. */
function fitsOnePage(): boolean {
  const card = document.querySelector('main');
  if (!card) {
    return false;
  }
  for (let size = 16; size >= 9; size--) {
    document.documentElement.style.fontSize = size + 'px';
    if (card.scrollHeight <= card.clientHeight && card.scrollWidth <= card.clientWidth) {
      return true;
    }
  }
  return false;
}

/**
 * Called for an authorised award, independently of consent to share it publicly.
 * The caller owns the local Chromium process. Each print gets a new offline context.
 */
export async function certificatePdf(
  browser: Pick<Browser, 'newPage'>,
  record: CertificateRecord,
  now: Date,
): Promise<Buffer | null> {
  if (!eligible(record, now)) {
    return null;
  }
  const details = certificateDetails(record, now);
  if (details.status !== 'valid') {
    return null;
  }
  const page = await browser.newPage({
    viewport: A4_LANDSCAPE,
    javaScriptEnabled: false,
    offline: true,
    serviceWorkers: 'block',
  });
  try {
    await page.emulateMedia({ media: 'print' });
    await page.setContent(certificateDocument(details), { timeout: 10_000 });
    if (!(await page.evaluate(fitsOnePage))) {
      throw new Error('The full certificate does not fit on one page.');
    }
    return await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true });
  } finally {
    await page.close();
  }
}
