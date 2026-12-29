// @vitest-environment node
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const signUpStatus = vi.hoisted(() => vi.fn());
vi.mock('../../_api/company-sign-up', () => ({ signUpStatus }));

const OPEN = { ok: true, data: { enabled: true, passwordRequired: false } };
const CLOSED = { ok: false, failure: { code: 'not_found', status: 404, requestId: null } };

async function show(status: unknown = OPEN) {
  // The answer about sign-up is kept for a minute, so each test starts with a fresh copy.
  vi.resetModules();
  signUpStatus.mockImplementation(() => status);
  signUpStatus.mockResolvedValue(status);
  const { frontPage } = await import('../front-page');
  const response = await frontPage();
  // Without the line breaks Prettier puts inside tags.
  const html = (await response.text()).replace(/\s+(?=>|\/>)/g, '').replace(/>\s+</g, '><');
  return { response, html };
}

const policy = (response: Response) => response.headers.get('content-security-policy');

beforeEach(() => {
  vi.stubEnv('LMS_WEB_URL', 'https://learn.example.org');
  vi.stubEnv('LMS_NAME', 'Example');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('the buttons', () => {
  it('leads to sign-up where a company can sign up, with sign-in beside it', async () => {
    const { html } = await show();
    expect(html.match(/href="\/sign-up"[^>]*>Sign up</g)).toHaveLength(4);
    expect(html.match(/href="\/sign-in"[^>]*>Log in</g)).toHaveLength(2);
    expect(html).toContain('On our servers');
    expect(html).toContain('Or let us run it for you.');
    expect(html).toContain('<p class="price">Let us run it</p>');
  });

  it('offers only sign-in where it cannot', async () => {
    const { html } = await show(CLOSED);
    expect(html).not.toContain('Sign up');
    expect(html).not.toContain('/sign-up');
    expect(html.match(/href="\/sign-in"[^>]*>Log in</g)).toHaveLength(3);
    expect(html).toContain('Install it free');
    expect(html).not.toMatch(/on our servers|let us run it/i);
  });

  it('does not wait long for an API that does not answer', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    signUpStatus.mockReturnValue(new Promise(() => {}));
    const { offersSignUp } = await import('../sign-up');
    const answer = offersSignUp();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await answer).toBe(false);
  });

  it('asks the API once a minute, not for every visitor', async () => {
    vi.resetModules();
    signUpStatus.mockClear().mockResolvedValue(OPEN);
    const { offersSignUp } = await import('../sign-up');
    expect([await offersSignUp(), await offersSignUp()]).toEqual([true, true]);
    expect(signUpStatus).toHaveBeenCalledTimes(1);
  });

  it('keeps nobody waiting for a newer answer', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    signUpStatus.mockReset().mockResolvedValue(OPEN);
    const { offersSignUp } = await import('../sign-up');
    await offersSignUp();
    await vi.advanceTimersByTimeAsync(60_000);
    signUpStatus.mockReturnValue(new Promise(() => {}));
    expect([await offersSignUp(), await offersSignUp()]).toEqual([true, true]);
    expect(signUpStatus).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await offersSignUp()).toBe(false);
  });
});

describe('the price', () => {
  it('says free first, then what it costs on our servers', async () => {
    vi.stubEnv('LMS_HOSTED_PRICE', '$3 per learner per year');
    const { html } = await show();
    expect(html).toMatch(/in minutes\.<br\s?\/?>\$3 per learner per year on our servers\./);
    expect(html).toContain('<p class="price">Free</p>');
    expect(html).toContain('<p class="price">$3<small>per learner per year</small></p>');
  });

  it('shows a line under the price when there is one', async () => {
    vi.stubEnv('LMS_HOSTED_PRICE', '$3 per learner per year | Free while we <launch>');
    const { html } = await show();
    expect(html).toContain(
      'per learner per year</small></p><p class="note">Free while we &#60;launch&#62;</p>',
    );
    expect(html).toContain('$3 per learner per year on our servers.');
    vi.stubEnv('LMS_HOSTED_PRICE', '$3 per learner per year');
    expect((await show()).html).not.toContain('class="note"');
  });

  it('says none where nobody can sign up', async () => {
    vi.stubEnv('LMS_HOSTED_PRICE', '$3 per learner per year');
    expect((await show(CLOSED)).html).not.toContain('$3');
  });

  it('writes a price as text, never as HTML', async () => {
    vi.stubEnv('LMS_HOSTED_PRICE', '<b>3 a<i>year');
    expect((await show()).html).not.toMatch(/<b>3|a<i>/);
  });

  it('shows no commands', async () => {
    expect((await show()).html).not.toMatch(/<pre|git clone/);
  });
});

describe('the name and logos', () => {
  it('shows a book and the name until there is a logo', async () => {
    const { html } = await show();
    expect(html).toContain('<title>Example LMS, the LMS your company owns</title>');
    expect(html.match(/src="\/maker-icon\.svg"[^>]*><span>Example LMS</g)).toHaveLength(2);
  });

  it('shows the logos of the install, and lets only their site send pictures', async () => {
    vi.stubEnv('LMS_LOGO', 'https://cdn.example.org/white.svg');
    vi.stubEnv('LMS_LOGO_ON_LIGHT', '/dark.svg');
    vi.stubEnv('LMS_FRONT_PAGE_MARK', 'https://cdn.example.org/mark.svg');
    vi.stubEnv('LMS_FRONT_PAGE_LINK', 'https://www.example.org');
    const { html, response } = await show();
    expect(html).toMatch(/src="\/dark\.svg"[^>]*><span>LMS</);
    expect(html).toMatch(/src="https:\/\/cdn\.example\.org\/white\.svg"[^>]*><span>LMS</);
    expect(html).toContain('<link rel="icon" href="https://cdn.example.org/mark.svg">');
    expect(html).toMatch(/href="https:\/\/www\.example\.org\/"[^>]*>www\.example\.org</);
    expect(policy(response)).toContain("img-src 'self' data: https://cdn.example.org;");
  });

  it('writes a name as text, never as HTML', async () => {
    vi.stubEnv('LMS_NAME', '<script>"x"</script>');
    const { html } = await show();
    expect(html).not.toContain('<script>"x"');
  });

  it('leaves out a footer link that is not https', async () => {
    vi.stubEnv('LMS_FRONT_PAGE_LINK', 'javascript:alert(1)');
    expect((await show()).html).not.toContain('alert(1)');
  });
});

describe('the page itself', () => {
  it('names its own address, from the settings', async () => {
    const { html } = await show();
    expect(html).toContain('<link rel="canonical" href="https://learn.example.org/">');
    expect(html).toContain('content="https://learn.example.org/entry/team.webp"');
  });

  it('claims no address when the install has none', async () => {
    vi.stubEnv('LMS_WEB_URL', '');
    vi.stubEnv('RENDER_EXTERNAL_URL', '');
    vi.stubEnv('NODE_ENV', 'production');
    expect((await show()).html).not.toContain('canonical');
  });

  it('runs no inline script and is not kept by shared caches', async () => {
    const { html, response } = await show();
    expect(policy(response)).toMatch(/^default-src 'self'; style-src 'self' 'unsafe-inline'; /);
    expect(html).not.toMatch(/<script(?![^>]* src=)|\son\w+="/);
    expect(response.headers.get('cache-control')).toBe('private, no-cache');
  });

  it('fills every value in, and every file it uses is there', async () => {
    const { html } = await show();
    expect(html).not.toMatch(/\{\{|undefined/);
    const files = [...html.matchAll(/(?:src|href)="(\/[^"]+\.\w+)"/g)].map((match) => match[1]);
    expect(files.length).toBeGreaterThan(20);
    const missing = files.filter((file) => !existsSync(join(process.cwd(), 'public', file!)));
    expect(missing).toEqual([]);
  });
});

it('uses the installation tab icon unless this front page has its own mark', async () => {
  vi.stubEnv('LMS_ICON', 'https://assets.example.org/tab.svg');
  const { html, response } = await show();
  expect(html).toContain('<link rel="icon" href="https://assets.example.org/tab.svg">');
  expect(policy(response)).toContain('https://assets.example.org');
  vi.stubEnv('LMS_FRONT_PAGE_MARK', '/front.png');
  expect((await show()).html).toContain('<link rel="icon" href="/front.png">');
});
