import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { EarnedCertificate } from '../EarnedCertificate';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const page = vi.hoisted((): { lms: string | null } => ({ lms: null }));
vi.mock('../../../_lms/page-lms', () => ({ pageLms: () => page.lms }));

const courseId = 'aaaabbbb-7faf-4904-8308-e9f1445c5315';
const award = {
  certificateId: '180235fc-0193-4916-b8d9-9e99f4720ee7',
  company: 'Northwind',
  recipient: 'Amelia Rose',
  course: 'Listening and feedback',
  completedOn: '2026-01-31',
  expiresOn: null,
  status: 'valid',
};
const send = vi.fn<typeof fetch>();
const saved: string[] = [];

beforeEach(() => {
  page.lms = null;
  resetNavigation();
  saved.length = 0;
  send.mockReset();
  vi.stubGlobal('fetch', send);
  URL.createObjectURL = () => 'blob:synthetic';
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open() {
  renderInTheme(<EarnedCertificate courseId={courseId} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Certificate' }));
  await screen.findByRole('dialog', { name: 'Certificate' });
}

describe('an earned certificate', () => {
  it('asks only about this course and saves the owner’s file once', async () => {
    send
      .mockResolvedValueOnce(Response.json(award))
      .mockResolvedValueOnce(
        new Response('%PDF-1.7\n%%EOF', { headers: { 'content-type': 'application/pdf' } }),
      );
    await open();
    const button = screen.getByRole('button', { name: 'Download PDF' });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(saved).toEqual(['certificate.pdf']));
    expect(send.mock.calls.map(([url]) => url)).toEqual([
      `/learner-api/me/courses/${courseId}/certificate`,
      `/learner-api/me/certificates/${award.certificateId}/download`,
    ]);
  });

  it('shows the logo of the company this page is of', async () => {
    page.lms = 'company-a';
    const brand = { picture: '/learner-api/me/logo?v=1' };
    send.mockResolvedValueOnce(Response.json({ ...award, brand }));
    await open();
    const logo = screen.getByRole('dialog').querySelector('img');
    expect(logo?.getAttribute('src')).toBe('/learner-api/me/logo?v=1&lms=company-a');
  });

  it('does not offer a download for an expired award', async () => {
    send.mockResolvedValueOnce(
      Response.json({ ...award, status: 'expired', expiresOn: '2026-02-28' }),
    );
    await open();
    expect(screen.getByText('Expired')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download PDF' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull();
  });

  it('does not save a refused or redirected response as a PDF', async () => {
    send.mockResolvedValueOnce(Response.json(award)).mockResolvedValueOnce(new Response('Sign in'));
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await screen.findByText(/file could not be made/i);
    expect(saved).toHaveLength(0);
  });

  it('does not carry an award into another course with no certificate', async () => {
    send.mockResolvedValueOnce(Response.json(award)).mockResolvedValueOnce(Response.json(null));
    const view = renderInTheme(<EarnedCertificate courseId={courseId} />);
    await screen.findByRole('button', { name: 'Certificate' });
    view.rerender(<EarnedCertificate courseId="4d122aae-c33a-4b8a-8b5e-347bbeb7aab1" />);
    expect(screen.queryByRole('button')).toBeNull();
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('button')).toBeNull();
  });
});
