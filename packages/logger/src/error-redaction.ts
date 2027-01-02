import { type Attributes } from '@opentelemetry/api';
import { type SpanProcessor } from '@opentelemetry/sdk-trace';

const MESSAGE = 'exception.message';
const STACK = 'exception.stacktrace';

/** Where it happened, without the words: those stand between the name and the first frame. */
function framesOnly(stack: string, message: string): string | undefined {
  const start = message ? stack.indexOf(message) : 0;
  if (start < 0) {
    return undefined;
  }
  const frames = stack
    .slice(start + message.length)
    .split('\n')
    .filter((line) => /^\s+at /.test(line));
  return frames.length > 0 ? frames.join('\n') : undefined;
}

function withoutWords(attributes: Attributes): void {
  const { [MESSAGE]: message, [STACK]: stack } = attributes;
  delete attributes[MESSAGE];
  delete attributes[STACK];
  const frames = framesOnly(String(stack ?? ''), String(message ?? ''));
  if (frames) {
    attributes[STACK] = frames;
  }
}

/**
 * The words of an error stay out of a span, as they stay out of an answer: a failed query quotes
 * its values, and those are names and emails. Its type or code stays, and where it happened. The
 * request log has the reason, and the same trace id. Stands before the processor that exports.
 */
export const redactErrors: SpanProcessor = {
  onStart: () => undefined,
  onEnd: (span) => {
    delete span.status.message;
    for (const { attributes } of span.events) {
      if (attributes) {
        withoutWords(attributes);
      }
    }
  },
  forceFlush: () => Promise.resolve(),
  shutdown: () => Promise.resolve(),
};
