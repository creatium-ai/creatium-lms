import { PageDraft } from '@open-lms/contracts';
import { ApiError } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { AiProviderError } from './call.js';

const MAX_LENGTH = 12_000;

/** What the provider wrote, as paragraphs without any markup of ours. */
export function paragraphsOf(text: string): PageDraft {
  if (text.length > MAX_LENGTH) {
    throw new AiProviderError('no_answer');
  }
  const paragraphs = text
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const result = PageDraft.safeParse({ paragraphs });
  if (!result.success) {
    throw new AiProviderError('no_answer');
  }
  return result.data;
}

interface Words {
  /** For the log. */
  msg: string;
  notSetUp: string;
  failed: string;
}

/** Why there is no text, without what the provider said. Any other error stays what it is. */
export function noText(error: unknown, log: Log, { msg, notSetUp, failed }: Words): unknown {
  if (!(error instanceof AiProviderError)) {
    return error;
  }
  const { reason } = error;
  log({ level: 'info', msg, reason });
  return reason === 'not_set_up' || reason === 'key_unreadable'
    ? new ApiError('conflict', notSetUp)
    : new ApiError('provider_unavailable', failed);
}
