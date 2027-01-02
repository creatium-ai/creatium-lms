import { SpanStatusCode, trace } from '@opentelemetry/api';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import { afterEach, expect, it } from 'vitest';
import { tracedWork } from '../traced-work.js';

afterEach(() => trace.disable());

function collecting() {
  const exporter = new InMemorySpanExporter();
  trace.setGlobalTracerProvider(
    new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }),
  );
  return exporter;
}

const counting = (work: () => Promise<number>) =>
  tracedWork({
    name: 'job mail',
    attributes: { job: 'mail' },
    work,
    describe: (failures) => ({ failed: failures > 0, attributes: { failures } }),
  });

it.each([
  [0, SpanStatusCode.UNSET],
  [3, SpanStatusCode.ERROR],
])('ends the span with what the work says about %s failures', async (failures, code) => {
  const exporter = collecting();
  await expect(counting(async () => failures)).resolves.toBe(failures);
  const [span] = exporter.getFinishedSpans();
  expect(span).toMatchObject({
    name: 'job mail',
    attributes: { job: 'mail', failures },
    status: { code },
  });
});

it('ends the span and passes the error on when the work throws, without its words', async () => {
  const exporter = collecting();
  const error = new Error('about ada@example.test');
  await expect(counting(() => Promise.reject(error))).rejects.toBe(error);
  const [span] = exporter.getFinishedSpans();
  expect(span?.status).toEqual({ code: SpanStatusCode.ERROR });
  expect(span?.events).toEqual([]);
});

it('only runs the work without a collector', async () => {
  await expect(counting(async () => 0)).resolves.toBe(0);
});
