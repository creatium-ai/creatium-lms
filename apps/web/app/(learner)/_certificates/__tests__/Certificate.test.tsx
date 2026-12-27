import type { CertificateDetails } from '@open-lms/contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Certificate } from '../Certificate';

const award: CertificateDetails = {
  company: 'Northwind',
  course: 'Customer conversations',
  recipient: 'Amelia Rose',
  completedOn: '2026-03-28',
  expiresOn: '2027-03-28',
  status: 'valid',
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a printable certificate of completion', () => {
  it('identifies the award and offers the browser print dialog', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(<Certificate award={award} />);
    expect(screen.getByRole('heading').textContent).toBe('Certificate of completion');
    for (const value of [award.company, award.course, award.recipient, 'Valid']) {
      expect(screen.getByText(value)).toBeTruthy();
    }
    expect(screen.getByText('28 March 2026').getAttribute('datetime')).toBe(award.completedOn);
    expect(screen.getByText('28 March 2027').getAttribute('datetime')).toBe(award.expiresOn);
    fireEvent.click(screen.getByRole('button', { name: 'Print or save as PDF' }));
    expect(print).toHaveBeenCalledOnce();
  });

  it('makes a permanent award clear', () => {
    render(<Certificate award={{ ...award, expiresOn: null }} />);
    expect(screen.getByText('Never')).toBeTruthy();
  });

  it.each(['expired', 'withdrawn'] as const)('shows the %s status and hides printing', (status) => {
    render(<Certificate award={{ ...award, status }} />);
    expect(screen.getByText(new RegExp(status, 'i'))).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
