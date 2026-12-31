import { certificateDetails, Title, type CertificateRecord } from '@open-lms/contracts';
import PDFDocument from 'pdfkit';
import { drawCertificate, type PrintBrand } from './document.js';
import { localFonts } from './face.js';

// A completion is kept as a day. Where clocks are ahead of UTC, that day starts up to 14 hours early.
const AHEAD_OF_UTC_MS = 14 * 60 * 60 * 1000;

const EMAIL = /[^\s@]@[^\s@]+\.[^\s@]/;

/** "Safety@Work" is a title. An email address is not. */
function printable(label: string): boolean {
  return Title.safeParse(label).success && !EMAIL.test(label.normalize('NFKC'));
}

function eligible(record: CertificateRecord, now: Date): boolean {
  return (
    record.withdrawn === false &&
    Date.parse(record.award.completedAt) <= now.getTime() + AHEAD_OF_UTC_MS &&
    printable(record.company) &&
    printable(record.course)
  );
}

function page({ award }: CertificateRecord): PDFKit.PDFDocument {
  return new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    tagged: true,
    displayTitle: true,
    lang: 'en',
    margin: 0,
    // A fixed day, so the same certificate is the same file each time.
    info: { Title: 'Certificate of completion', CreationDate: new Date(award.completedAt) },
  });
}

/** Renders entirely in Node from an authorised record, without fetching a logo or font. */
export async function certificatePdf(
  record: CertificateRecord,
  now: Date,
  brand?: PrintBrand,
): Promise<Buffer | null> {
  if (!eligible(record, now)) {
    return null;
  }
  const details = certificateDetails(record, now);
  if (details.status !== 'valid') {
    return null;
  }
  const fonts = await localFonts(details);
  return new Promise<Buffer>((resolve, reject) => {
    const doc = page(record);
    const buffers: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.once('error', reject);
    doc.once('end', () => resolve(Buffer.concat(buffers)));
    doc.once('pageAdded', () => reject(new Error('The full certificate must fit on one page.')));
    try {
      for (const [file, bytes] of fonts) {
        doc.registerFont(file, bytes);
      }
      drawCertificate(doc, details, brand);
      doc.end();
    } catch (error) {
      doc.destroy();
      reject(error);
    }
  });
}
