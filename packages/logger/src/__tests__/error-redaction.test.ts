import { SpanStatusCode } from '@opentelemetry/api';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import { afterEach, expect, it } from 'vitest';
import { redactErrors } from '../error-redaction.js';

const exporter = new InMemorySpanExporter();
const provider = new TracerProvider({
  spanProcessors: [redactErrors, new SimpleSpanProcessor({ exporter })],
});
afterEach(() => exporter.reset());

function sentFor(error: Error | string) {
  const span = provider.getTracer('test').startSpan('GET /people');
  span.recordException(error);
  span.setStatus({ code: SpanStatusCode.ERROR, message: String(error) });
  span.end();
  const [sent] = exporter.getFinishedSpans();
  return { status: sent?.status, error: sent?.events[0]?.attributes };
}

it('keeps the type and the place of a failed query, and none of its values', () => {
  const values = 'Failed query: select "email" = $1\nparams: ada@example.test\n    at Ada Lovelace';
  const { status, error } = sentFor(new TypeError(values));

  expect(status).toEqual({ code: SpanStatusCode.ERROR });
  expect(Object.keys(error ?? {}).sort()).toEqual(['exception.stacktrace', 'exception.type']);
  expect(error?.['exception.type']).toBe('TypeError');
  expect(error?.['exception.stacktrace']).toMatch(/^\s+at .*error-redaction\.test\.ts/);
  expect(JSON.stringify(error)).not.toMatch(/ada/i);
});

it('keeps the code of a database error', () => {
  const taken = Object.assign(new Error('Key (email)=(ada@example.test) exists'), {
    code: '23505',
  });
  expect(sentFor(taken).error?.['exception.type']).toBe('23505');
});

it('leaves the whole stack out when it does not hold the message', () => {
  const error = new Error('changed later');
  error.stack = 'Error: first words, about Ada\n    at Ada Lovelace';
  expect(sentFor(error).error).toEqual({ 'exception.type': 'Error' });
});

it('leaves out an error that is only words', () => {
  expect(sentFor('Ada was here').error).toEqual({});
});

it('changes nothing of a span without an error', () => {
  const span = provider.getTracer('test').startSpan('GET /people', { attributes: { a: 1 } });
  span.addEvent('asked again');
  span.end();
  const [sent] = exporter.getFinishedSpans();
  expect(sent?.attributes).toEqual({ a: 1 });
  expect(sent?.events.map((event) => event.name)).toEqual(['asked again']);
});
