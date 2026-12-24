import { isDeepStrictEqual } from 'node:util';
import { type Log } from '../http/request-context.js';
import { noMailer, type Mailer, type MailMessage, type MailResult } from './mailer.js';
import { checkedSmtpSettings, mailSettings, type SmtpSettings } from './settings.js';
import { smtpMailer, type SmtpMailer } from './smtp.js';

type Env = Readonly<Record<string, string | undefined>>;
type ReadSettings = () => Promise<SmtpSettings | undefined>;
const REFRESH_MS = 30_000;

export interface LiveMailer extends Mailer {
  /** The server's environment takes precedence over any saved settings. */
  readonly server: boolean;
  /** Called once the database is ready, before the first request. */
  start(read: ReadSettings, log: Log): Promise<void>;
  replace(settings: SmtpSettings | undefined): void;
  close(): void;
}

class RunningMail implements LiveMailer {
  readonly server: boolean;
  #settings?: SmtpSettings;
  #pool?: SmtpMailer;
  #timer?: NodeJS.Timeout;
  #closed = false;
  #revision = 0;

  constructor(settings: SmtpSettings | undefined) {
    this.server = settings !== undefined;
    this.#pool = settings && smtpMailer(settings);
  }

  get configured(): boolean {
    return this.#pool !== undefined;
  }

  send(message: MailMessage): Promise<MailResult> {
    return (this.#pool ?? noMailer).send(message);
  }

  replace(settings: SmtpSettings | undefined): void {
    if (this.server || this.#closed) {
      return;
    }
    // Even saving the same settings invalidates a read started before that save.
    this.#revision++;
    const next = settings && checkedSmtpSettings(settings);
    if (isDeepStrictEqual(this.#settings, next)) {
      return;
    }
    const pool = next && smtpMailer(next);
    this.#pool?.close();
    this.#pool = pool;
    this.#settings = next;
  }

  async start(read: ReadSettings, log: Log): Promise<void> {
    if (this.server || this.#timer || this.#closed) {
      return;
    }
    let reading = false;
    const refresh = async () => {
      if (reading) {
        return;
      }
      reading = true;
      const before = this.#revision;
      try {
        const saved = await read();
        if (before === this.#revision) {
          this.replace(saved);
        }
      } catch {
        // A database or decryption error can contain private details.
        log({
          level: 'warn',
          msg: 'Could not read saved mail settings. Keeping current settings.',
        });
      } finally {
        reading = false;
      }
    };
    this.#timer = setInterval(() => void refresh(), REFRESH_MS);
    this.#timer.unref();
    await refresh();
  }

  close(): void {
    this.#closed = true;
    clearInterval(this.#timer);
    this.#pool?.close();
    this.#pool = undefined;
    this.#settings = undefined;
  }
}

/** Check the environment synchronously so a partial configuration still stops startup. */
export function startMail(env: Env): LiveMailer {
  return new RunningMail(mailSettings(env));
}
