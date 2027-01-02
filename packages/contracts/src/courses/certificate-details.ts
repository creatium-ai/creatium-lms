import { certificateExpired, CourseCertificate } from './certificate.js';

/** Names are captured when the award is issued, before a course or company can be renamed. */
export interface CertificateRecord {
  award: CourseCertificate;
  course: string;
  company: string;
  withdrawn: boolean;
  shared: boolean;
  /** Of the holder. UTC when it is not known. */
  timeZone: string | null;
}

/** The only fields needed to render a certificate. No account or enrolment identifiers. */
export interface CertificateDetails {
  company: string;
  course: string;
  recipient: string;
  completedOn: string;
  expiresOn: string | null;
  status: 'valid' | 'expired' | 'withdrawn';
}

function status(record: CertificateRecord, now: Date): CertificateDetails['status'] {
  if (record.withdrawn) {
    return 'withdrawn';
  }
  return certificateExpired(record.award, now, record.timeZone) ? 'expired' : 'valid';
}

/** Only for the authenticated owner or an authorised admin. */
export function certificateDetails(record: CertificateRecord, now: Date): CertificateDetails {
  const { completedAt, recipient, expiresOn } = CourseCertificate.parse(record.award);
  return {
    company: record.company,
    course: record.course,
    recipient,
    completedOn: completedAt.slice(0, 10),
    expiresOn,
    status: status(record, now),
  };
}

/** Require explicit consent. Suppress labels containing email addresses on public pages too. */
export function publicCertificate(record: CertificateRecord, now: Date): CertificateDetails | null {
  if (
    record.shared !== true ||
    [record.company, record.course].some((label) => label.normalize('NFKC').includes('@'))
  ) {
    return null;
  }
  return certificateDetails(record, now);
}
