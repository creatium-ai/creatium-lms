import { describe, expect, it } from 'vitest';
import { companySignUpMessage } from '../company-sign-up.js';

const request = {
  email: 'sam@example.org',
  name: 'Windmill & Finch',
  slug: 'windmill-finch',
  webOrigin: 'https://learn.example.org',
  minutes: 15,
  known: false,
};

describe('company sign-up mail', () => {
  it('shows the proposed company, the full code and its lifetime in both parts', () => {
    const mail = companySignUpMessage({ ...request, code: '012345' });
    expect(mail.to).toBe('sam@example.org');
    expect(mail.subject).not.toContain('012345');
    expect(mail.html).toContain('Windmill &amp; Finch');
    expect(mail.text).toContain('Windmill & Finch');
    for (const part of [mail.html, mail.text]) {
      expect(part).toContain('012345');
      expect(part).toContain('15 minutes');
      expect(part).toContain('https://learn.example.org/windmill-finch');
    }
    expect(mail.html).not.toContain('href=');
  });

  it('gives a known person a code to sign in with, no link, and not the requested company', () => {
    const mail = companySignUpMessage({ ...request, code: '012345', known: true });
    expect(mail.subject).toBe('Your sign-in code');
    for (const part of [mail.html, mail.text]) {
      expect(part).toContain('012345');
      expect(part).toContain('15 minutes');
      expect(part).toMatch(/already have an account/i);
      expect(part).not.toMatch(/Windmill|sign-up|learn\.example\.org/i);
    }
    expect(mail.html).not.toContain('href=');
  });

  it('keeps untrusted text on one line in the body and out of the headers', () => {
    const mail = companySignUpMessage({
      ...request,
      name: 'A <b> & "B"\r\nFrom: Another\u2028Sender',
      code: '123456',
    });
    expect(mail.subject).not.toMatch(/Another|From:|\r|\n/);
    expect(mail).not.toHaveProperty('from');
    expect(mail.html).toContain('A &lt;b&gt; &amp; &quot;B&quot; From: Another Sender');
    expect(mail.text).toContain('A <b> & "B" From: Another Sender');
  });

  it('keeps the proposed address on the configured site and in one path segment', () => {
    const mail = companySignUpMessage({ ...request, slug: '//other\n<a>', code: '123456' });
    for (const part of [mail.html, mail.text]) {
      expect(part).toContain('https://learn.example.org/%2F%2Fother%20%3Ca%3E');
    }
  });

  it.each([
    'https://elsewhere.test',
    '//elsewhere',
    'www.elsewhere.test',
    'help@elsewhere.test',
    'elsewhere。test',
  ])('never puts a link suggested by the name %s in either part', (name) => {
    const mail = companySignUpMessage({ ...request, name, code: '123456' });
    for (const part of [mail.html, mail.text]) {
      expect(part).not.toContain('elsewhere');
      expect(part).toContain('https://learn.example.org/windmill-finch');
    }
  });
});
