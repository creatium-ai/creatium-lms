import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { silentLog, type LogEntry } from '../../http/request-context.js';
import { type SmtpSettings } from '../settings.js';
import * as smtp from '../smtp.js';
import { startMail } from '../start.js';

const SAVED = { host: 'smtp.example.com', port: 587, secure: false, from: 'mail@example.com' };
const MESSAGE = { to: 'ada@example.com', subject: 'Hello', html: '<p>Hello</p>', text: 'Hello' };
const SERVER = {
  SMTP_HOST: 'relay.example.com',
  SMTP_PORT: '465',
  MAIL_FROM: 'relay@example.com',
  LMS_WEB_URL: 'https://lms.test',
};

// Track which pool actually sends and closes, without opening SMTP connections.
function pools() {
  const sent: SmtpSettings[] = [];
  const closed: SmtpSettings[] = [];
  vi.spyOn(smtp, 'smtpMailer').mockImplementation((settings) => ({
    configured: true,
    async send() {
      sent.push(settings);
      return { outcome: 'sent' };
    },
    close() {
      closed.push(settings);
    },
  }));
  return { sent, closed };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('live mail settings', () => {
  it('uses only the server configuration, even when asked to read the saved one', async () => {
    const { sent, closed } = pools();
    const mailer = startMail(SERVER);
    const read = vi.fn(async () => SAVED);
    await mailer.start(read, silentLog);
    await mailer.refresh();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mailer.server).toBe(true);
    expect(read).not.toHaveBeenCalled();
    expect(await mailer.send(MESSAGE)).toEqual({ outcome: 'sent' });
    expect(sent).toMatchObject([{ host: SERVER.SMTP_HOST, from: SERVER.MAIL_FROM }]);
    mailer.close();
    expect(closed).toEqual(sent);
  });

  it('uses the saved settings on startup and switches immediately on save and removal', async () => {
    const { sent, closed } = pools();
    const mailer = startMail({});
    const edited = { ...SAVED, from: 'updated@example.com' };
    const read = vi
      .fn<() => Promise<SmtpSettings | undefined>>()
      .mockResolvedValueOnce(SAVED)
      .mockResolvedValueOnce(edited)
      .mockResolvedValue(undefined);
    await mailer.start(read, silentLog);
    expect(mailer.server).toBe(false);
    expect(mailer.configured).toBe(true);
    await mailer.send(MESSAGE);
    await mailer.refresh();
    await mailer.send(MESSAGE);
    expect(sent).toEqual([SAVED, edited]);
    expect(closed).toEqual([SAVED]);
    await mailer.refresh();
    expect(closed).toEqual([SAVED, edited]);
    expect(mailer.configured).toBe(false);
    expect(await mailer.send(MESSAGE)).toEqual({ outcome: 'not_configured' });
    mailer.close();
  });

  it('polls every 30 seconds and keeps the pool open until a change, including password changes', async () => {
    const { sent, closed } = pools();
    const first = { ...SAVED, user: 'mailer', password: crypto.randomUUID() };
    const edited = { ...first, password: crypto.randomUUID() };
    const read = vi
      .fn<() => Promise<SmtpSettings | undefined>>()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce({ ...first })
      .mockResolvedValueOnce(edited)
      .mockResolvedValue(undefined);
    const mailer = startMail({});
    await mailer.start(read, silentLog);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(read).toHaveBeenCalledTimes(2);
    expect(closed).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await mailer.send(MESSAGE);
    expect(sent).toEqual([edited]);
    expect(closed).toEqual([first]);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(mailer.configured).toBe(false);
    expect(closed).toEqual([first, edited]);
    mailer.close();
  });

  it('retries an unavailable store and keeps the last working settings without logging values', async () => {
    const { sent, closed } = pools();
    const failure = new Error('a private database error');
    const read = vi
      .fn()
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(SAVED)
      .mockRejectedValue(failure);
    const logged: LogEntry[] = [];
    const mailer = startMail({});
    await mailer.start(read, (entry) => logged.push(entry));
    expect(mailer.configured).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    await mailer.send(MESSAGE);
    expect(sent).toEqual([SAVED]);
    expect(closed).toEqual([]);
    expect(logged).toHaveLength(2);
    expect(JSON.stringify(logged)).not.toContain(failure.message);
    mailer.close();
  });

  it('never overlaps reads, and a change is only done once a read that began after it is', async () => {
    const { sent } = pools();
    const pending = Promise.withResolvers<SmtpSettings>();
    const edited = { ...SAVED, host: 'updated.example.com' };
    const read = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue(edited);
    const mailer = startMail({});
    await mailer.start(read, silentLog);
    await vi.advanceTimersByTimeAsync(30_000);
    const done = vi.fn();
    const changes = [mailer.refresh(), mailer.refresh()].map((change) => change.then(done));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(done).not.toHaveBeenCalled();
    pending.resolve(SAVED);
    await Promise.all(changes);
    expect(read).toHaveBeenCalledTimes(3);
    await mailer.send(MESSAGE);
    expect(sent).toEqual([edited]);
    mailer.close();
  });

  it('stops polling and closes the pool once even if a read finishes after shutdown', async () => {
    const { closed } = pools();
    const pending = Promise.withResolvers<SmtpSettings>();
    const read = vi.fn().mockResolvedValueOnce(SAVED).mockReturnValue(pending.promise);
    const mailer = startMail({});
    await mailer.start(read, silentLog);
    await vi.advanceTimersByTimeAsync(30_000);
    mailer.close();
    pending.resolve({ ...SAVED, port: 465 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(mailer.configured).toBe(false);
    mailer.close();
    expect(closed).toEqual([SAVED]);
  });
});
