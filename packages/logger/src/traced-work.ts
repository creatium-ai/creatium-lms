import { SpanStatusCode, trace, type Attributes } from '@opentelemetry/api';

interface TracedWork<Result> {
  /** From a fixed list, never with an id or a name in it: a collector groups by it. */
  name: string;
  attributes: Attributes;
  work: () => Promise<Result>;
  /** What the span says about how the work ended. */
  describe: (result: Result) => { failed: boolean; attributes: Attributes };
}

/**
 * Runs work that no request asked for as one span, so its log lines and everything it asks for
 * carry the same trace. The span holds no text of an error: that can quote somebody's name.
 * Without a collector it only runs the work.
 */
export function tracedWork<Result>(traced: TracedWork<Result>): Promise<Result> {
  const { name, attributes, work, describe } = traced;
  return trace.getTracer('open-lms').startActiveSpan(name, { attributes }, async (span) => {
    try {
      const result = await work();
      const ended = describe(result);
      span.setAttributes(ended.attributes);
      if (ended.failed) {
        span.setStatus({ code: SpanStatusCode.ERROR });
      }
      return result;
    } catch (error) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}
