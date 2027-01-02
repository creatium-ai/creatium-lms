import { describe, expect, it } from 'vitest';
import { certificateDetails, publicCertificate } from '../certificate-details.js';

const record = {
  award: {
    organisationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    courseId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    recipient: 'Amelia Rose',
    completedAt: '2026-06-01T21:14:00Z',
    expiresOn: '2027-06-01',
  },
  course: 'Customer conversations',
  company: 'Northwind',
  withdrawn: false,
  shared: false,
  timeZone: null,
};
const now = new Date('2026-07-01');
const shared = { ...record, shared: true };

describe('certificate details', () => {
  it('allows a private copy while suppressing a public one', () => {
    expect(certificateDetails(record, now).recipient).toBe('Amelia Rose');
    expect(publicCertificate(record, now)).toBeNull();
  });

  it('only projects the fields needed for verification', () => {
    const withEmail = { ...shared, email: 'amelia@example.org' };
    expect(publicCertificate(withEmail, now)).toEqual({
      company: 'Northwind',
      course: 'Customer conversations',
      recipient: 'Amelia Rose',
      completedOn: '2026-06-01',
      expiresOn: '2027-06-01',
      status: 'valid',
    });
  });

  it.each(['course', 'company'])('prevents an address leaking via %s', (key) => {
    expect(publicCertificate({ ...shared, [key]: 'contact@example.org' }, now)).toBeNull();
  });

  it.each([
    [null, '2027-06-01T00:00:00Z'],
    ['West/Nowhere', '2027-06-01T00:00:00Z'],
    ['America/New_York', '2027-06-01T04:00:00Z'],
    ['Asia/Kolkata', '2027-05-31T18:30:00Z'],
  ])('expires when the day begins for its holder, in %s', (timeZone, from) => {
    const at = (ms: number) => certificateDetails({ ...record, timeZone }, new Date(ms)).status;
    expect([at(Date.parse(from) - 1), at(Date.parse(from))]).toEqual(['valid', 'expired']);
  });

  it('shows withdrawals even after expiry', () => {
    const after = new Date('2027-06-01');
    expect(publicCertificate(shared, after)?.status).toBe('expired');
    expect(publicCertificate({ ...shared, withdrawn: true }, after)?.status).toBe('withdrawn');
  });
});
