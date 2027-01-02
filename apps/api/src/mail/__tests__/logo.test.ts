import { describe, expect, it } from 'vitest';
import { newCoursesMessage } from '../course-message.js';
import { inviteMessage } from '../invite-message.js';
import { logoHtml, type MailLogo } from '../logo.js';
import { reminderMessage } from '../reminder-message.js';

const logoOf = (width: number, height: number, url = 'https://lms.test/logo'): MailLogo => ({
  ...{ url, width, height },
});
const attributeSize = (html: string) =>
  /width="(\d+)" height="(\d+)"/.exec(html)?.slice(1).map(Number);

describe('the logo of a mail', () => {
  it.each([
    ['an ordinary one is 32 pixels high', 300, 64, 150, 32],
    ['a square one too', 640, 640, 32, 32],
    ['a small one is drawn larger', 40, 16, 80, 32],
    ['a very wide one is as wide as a phone has room for', 640, 29, 280, 13],
    ['a line is not nothing', 640, 1, 280, 1],
  ])('sets Outlook attributes when %s', (_what, width, height, shownWidth, shownHeight) => {
    const [html] = logoHtml('Acme', logoOf(width, height));
    expect(attributeSize(html)).toEqual([shownWidth, shownHeight]);
  });

  it.each([logoOf(640, 29), logoOf(64, 64), logoOf(1, 640), { url: 'https://lms.test/logo' }])(
    'uses the current image’s proportions even if an already-sent email had a different image: %o',
    (logo) => {
      const [html] = logoHtml('Acme', logo);
      expect(html).toContain('width:auto;height:auto;max-width:100%;max-height:32px;');
    },
  );

  it.each([
    ['its size could not be read', { url: 'https://lms.test/logo' }],
    ['it says it has no width', logoOf(0, 64)],
  ])('keeps within both limits when %s', (_what, logo) => {
    const [html] = logoHtml('Acme', logo);
    expect(html).toContain('src="https://lms.test/logo" alt="Acme" height="32" style="');
    expect(html).toContain('max-width:100%;max-height:32px;');
    expect(html).not.toContain('NaN');
  });

  it('says the name where images are off', () => {
    expect(logoHtml('A & "B"', logoOf(64, 64))[0]).toContain('alt="A &amp; &quot;B&quot;"');
  });

  it.each([undefined, logoOf(64, 64, 'javascript:alert(1)')])('is not there for %j', (logo) => {
    expect(logoHtml('Acme', logo)).toEqual([]);
  });

  it('is the same in every mail that has one', () => {
    const links = { courseUrl: () => 'https://lms.test/1', coursesUrl: 'https://lms.test' };
    const letter = {
      ...{ to: 'ada@example.com', name: 'Ada', company: { name: 'Acme', slug: 'acme' } },
      courses: [
        { id: 'one', title: 'One', dueAt: new Date(), inDays: 1, overdue: false, started: false },
      ],
    };
    const logo = logoOf(640, 29);
    const [html] = logoHtml('Acme', logo);
    const invite = inviteMessage({
      ...{ organisationName: 'Acme', recipientEmail: 'ada@example.com', expiresInDays: 7, logo },
      inviteUrl: 'https://lms.test/invite/q83v',
      joining: { roles: [], secondStep: false, choosesPassword: true },
    });
    for (const mail of [
      invite,
      newCoursesMessage(letter, { ...links, logo }),
      reminderMessage(letter, { ...links, logo }),
    ]) {
      expect(mail.html).toContain(html);
    }
  });
});
