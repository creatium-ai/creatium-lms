import { expect, it } from 'vitest';
import { type SavedSupportRequest } from '@open-lms/db';
import { supportMessage } from '../message.js';

const saved: SavedSupportRequest = {
  request: {
    id: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a03',
    organisationId: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a02',
    askedBy: null,
    subject: 'Broken <b>page</b>\r\nBcc: other@example.com',
    message: 'Line one\n<script>alert("x")</script>',
    status: 'open',
    emailedAt: null,
    createdAt: new Date(),
  },
  company: { name: 'Example & Sons', slug: 'example' },
};
const from = { email: 'asha@example.com', displayName: 'Asha <Rao>' };
const mail = supportMessage('help@example.com', from, saved);

it('goes to the help address, and a reply to the person', () => {
  expect(mail).toMatchObject({ to: 'help@example.com', replyTo: 'asha@example.com' });
});

it('keeps the subject on one line', () => {
  expect(mail.subject).toBe('Broken <b>page</b> Bcc: other@example.com');
});

it('shows what was typed as text, never as HTML', () => {
  expect(mail.html).not.toMatch(/<script|<b>|<Rao>|& Sons/);
  expect(mail.html).toContain('&lt;script&gt;');
  expect(mail.text).toContain('Line one\n<script>alert("x")</script>');
});

it('says who asked and from which company', () => {
  expect(mail.text).toContain('From: Asha <Rao>, asha@example.com');
  expect(mail.text).toContain('Company: Example & Sons (example)');
});
