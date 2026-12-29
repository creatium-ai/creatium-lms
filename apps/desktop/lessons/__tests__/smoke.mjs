/* global window, navigator */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { server, tool, requests, plays, launches, tls, reads } from './fixture.mjs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, expect } from '@playwright/test';
import { executablePath, port, nextSite, siteWindow } from '../../__tests__/runtime.mjs';
import { closeApp, within } from '../../permissions/__tests__/wait.mjs';

async function capture(child, device) {
  return within(
    device,
    child.evaluate(async (type) => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ [type]: true });
        stream.getTracks().forEach((track) => track.stop());
        return true;
      } catch (error) {
        return error.name;
      }
    }, device),
  );
}

const profile = await mkdtemp(path.join(tmpdir(), 'lms-lessons-'));
let app;
try {
  for (const fixture of [server, tool]) {
    fixture.listen(0, '127.0.0.1');
    await once(fixture, 'listening');
  }
  const origin = 'https://learn.test';
  const rules = ['learn.test', 'link.test', 'tool.test'].map(
    (host) => 'MAP ' + host + ' 127.0.0.1:' + port(host === 'learn.test' ? server : tool),
  );
  app = await electron.launch({
    executablePath,
    args: [
      '--no-proxy-server',
      '--host-resolver-rules=' + rules.join(','),
      '--use-fake-device-for-media-stream',
      '--disable-features=UserMediaCaptureOnFocus',
      path.resolve(import.meta.dirname, '../..'),
      '--hidden',
      '--user-data-dir=' + profile,
    ],
    timeout: 60000,
  });
  const launcher = await app.firstWindow();
  await app.evaluate(
    ({ app, dialog, systemPreferences }, { cert, folder }) => {
      app.on('session-created', (session) => {
        session.setCertificateVerifyProc(({ hostname, certificate }, verify) => {
          const known = ['learn.test', 'link.test', 'tool.test'].includes(hostname);
          verify(known && certificate.data.replace(/\s/g, '') === cert ? 0 : -2);
        });
      });
      const questions = [];
      Object.assign(dialog, {
        questions,
        async showMessageBox(win, question) {
          questions.push([win.getTitle(), question.detail]);
          return { response: question.message.includes('microphone') ? 1 : 0 };
        },
        showSaveDialogSync: (_win, options) => folder + '/' + options.defaultPath,
      });
      if (systemPreferences.askForMediaAccess) {
        systemPreferences.askForMediaAccess = async () => true;
        systemPreferences.getMediaAccessStatus = () => 'granted';
      }
    },
    { cert: tls.cert.replace(/\s/g, ''), folder: profile },
  );
  const address = launcher.getByLabel('LMS address');
  await address.fill(origin + '/lesson');
  const opened = nextSite(app, 20000);
  await address.press('Enter');
  const page = await opened;
  await expect(address).toHaveValue('');
  const win = await siteWindow(app, page);
  await win.evaluate((w) => {
    // A hidden window does not receive focus from the operating system.
    w.focus = () =>
      w.contentView.children[0].webContents.executeJavaScript(
        "window.dispatchEvent(new Event('focus'))",
      );
  });
  for (const [index, [url, body]] of launches.entries()) {
    await page.getByText('Start ' + index).click();
    await expect.poll(() => requests.length).toBe(index + 1);
    assert.deepEqual(requests[index], { url, method: 'POST', body, origin, cookie: 'course=one' });
    await expect(page).toHaveURL(origin + '/lesson');
    await expect.poll(() => app.windows().length).toBe(4);
    const child = app
      .windows()
      .find((p) => p !== launcher && p !== page && !p.url().endsWith('/bar.html'));
    await expect(child).toHaveURL('https://tool.test/play');
    await expect(child.locator('body')).toHaveText('Tool');
    assert.equal(plays.length, index + 1);
    assert.deepEqual(plays[index], ['GET', 'tool.test', undefined]);
    assert.ok(
      await child.evaluate(
        () =>
          !window.opener && !('desktop' in window || 'require' in window || 'process' in window),
      ),
    );
    const lessonWindow = await app.browserWindow(child);
    assert.equal(await lessonWindow.evaluate((w) => w.getTitle()), 'tool.test');
    if (index === 0) {
      assert.equal(await capture(child, 'audio'), true);
      assert.equal(await capture(child, 'video'), 'NotAllowedError');
      assert.deepEqual(await app.evaluate(({ dialog }) => dialog.questions), [
        ['tool.test', 'https://tool.test'],
        ['tool.test', 'https://tool.test'],
      ]);
      await child.getByText('Tool').click();
      await expect
        .poll(() => readFile(path.join(profile, 'lesson.txt'), 'utf8').catch(() => ''))
        .toBe('Notes');
    }
    if (index === 1) {
      assert.equal(await capture(child, 'audio'), 'NotAllowedError');
      assert.equal(await app.evaluate(({ dialog }) => dialog.questions.length), 2);
    }
    const before = reads;
    await child.close();
    await expect.poll(() => reads).toBeGreaterThan(before);
    await expect(page).toHaveURL(origin + '/lesson');
  }
  await page.getByText('Link').click();
  await expect(page).toHaveURL(origin + '/lti/start');
  assert.equal(requests.at(-1).method, 'GET');
  assert.equal(app.windows().length, 3);
} finally {
  for (const fixture of [server, tool]) {
    fixture.close();
    fixture.closeAllConnections();
  }
  try {
    if (app) {
      await closeApp(app);
    }
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
