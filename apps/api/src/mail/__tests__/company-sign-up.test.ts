import { describe, expect, it } from 'vitest';
import { companySignUpMessage } from '../company-sign-up.js';

const request = {
  email: 'sam@example.org',
  name: 'Windmill & Finch',
  lmsName: 'Example LMS',
  minutes: 15,
  known: false,
  mayMake: false,
};

describe('company sign-up mail', () => {
  it('shows the proposed company, the full code and its lifetime in both parts', () => {
    const mail = companySignUpMessage({ ...request, code: '012345' });
    expect(mail.to).toBe('sam@example.org');
    expect(mail.subject).toBe('Your sign-up code to Example LMS: 012345');
    expect(mail.html).toContain('Windmill &amp; Finch');
    expect(mail.text).toContain('Windmill & Finch');
    for (const part of [mail.html, mail.text]) {
      expect(part).toContain('012345');
      expect(part).toContain('15 minutes');
      expect(part).toContain('is your sign-up code');
    }
    expect(mail.html).not.toContain('href=');
  });

  it('gives a known person a code to sign in with, no link, and not the requested company', () => {
    const mail = companySignUpMessage({ ...request, code: '012345', known: true });
    expect(mail.subject).toBe('Your sign-in code to Example LMS: 012345');
    for (const part of [mail.html, mail.text]) {
      expect(part).toContain('012345');
      expect(part).toContain('15 minutes');
      expect(part).toMatch(/already have an account/i);
      expect(part).not.toMatch(/Windmill|sign-up/i);
    }
    expect(mail.html).not.toContain('href=');
  });

  it('tells a known person that the code may also make the company they typed', () => {
    const mail = companySignUpMessage({ ...request, code: '012345', known: true, mayMake: true });
    expect(mail.subject).toBe('Your code to sign in and make a new LMS: 012345');
    expect(mail.text).toContain(
      'This code signs you in and also makes Windmill & Finch, if your account can have a new LMS. ' +
        'If you only want to sign in, ignore this code and use the sign-in page.',
    );
    expect(mail.html).toContain('Windmill &amp; Finch');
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

  it.each([
    'https://elsewhere.test',
    '//elsewhere',
    'www.elsewhere.test',
    'help@elsewhere.test',
    'elsewhere。test',
    'elsewhere.co',
    'elsewhere.рф',
    'elsewhere.xn--p1ai',
    'elsewhere｡test',
    'ｅｌｓｅｗｈｅｒｅ．ｔｅｓｔ',
    'elsewhere.test N.V.',
    'elsewhere 10.0.0.1',
    'elsewhere １０．０．０．１',
    'elsewhere www.a',
    'elsewhere http://a',
    // Signs nobody sees, and marks on a letter, do not end an address.
    'elsewhere.\u200Btest',
    'elsewhere.t\u00ADest',
    'elsewhere.t\u2060\u200Dest',
    'elsewhere.\u3164test',
    'elsewhere.\u0301test',
    'elsewhere.t\u0334e\u0334st',
    'elsewhere/\u200B/a',
  ])('never puts a link suggested by the name %s in either part', (name) => {
    const fresh = companySignUpMessage({ ...request, name, code: '123456' });
    const mayMake = { known: true, mayMake: true };
    const known = companySignUpMessage({ ...request, name, code: '123456', ...mayMake });
    for (const part of [fresh.html, fresh.text, known.html, known.text]) {
      expect(part).not.toContain('elsewhere');
      expect(part).toMatch(/create |makes /);
      expect(part).toContain('your company');
    }
  });

  it.each(['Fiat S.p.A.', 'Philips N.V.', 'Acme Co., Ltd.', 'J.P. Morgan', 'U.S. Steel'])(
    'shows the real name %s',
    (name) => {
      const { html, text } = companySignUpMessage({ ...request, name, code: '123456' });
      expect(html).toContain(`>${name}<`);
      expect(text).toContain(name);
    },
  );
});
