import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { newWebhookSecret, signedHeaders } from '../signature.js';

/** The example that the Standard Webhooks libraries are tested with. */
const EXAMPLE = {
  secret: 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw',
  message: {
    id: 'msg_p5jXN8AQM9LWM0D4loKWxJek',
    sentAt: new Date(1_614_265_330_000),
    body: '{"test": 2432232314}',
  },
  signature: 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
};

describe('signing a webhook', () => {
  it('signs the published Standard Webhooks example as published', () => {
    expect(signedHeaders(EXAMPLE.message, [EXAMPLE.secret])).toEqual({
      'webhook-id': 'msg_p5jXN8AQM9LWM0D4loKWxJek',
      'webhook-timestamp': '1614265330',
      'webhook-signature': EXAMPLE.signature,
    });
  });

  it('gives one signature for each secret, in their order', () => {
    const other = newWebhookSecret();
    const alone = signedHeaders(EXAMPLE.message, [other])['webhook-signature'];
    const both = signedHeaders(EXAMPLE.message, [other, EXAMPLE.secret])['webhook-signature'];
    expect(both).toBe(`${alone} ${EXAMPLE.signature}`);
  });

  it('signs the bytes of a body that is not plain ASCII', () => {
    const message = { ...EXAMPLE.message, body: '{"title":"Überblick 📚"}' };
    const key = Buffer.from(EXAMPLE.secret.slice('whsec_'.length), 'base64');
    const bytes = Buffer.from(`${message.id}.1614265330.${message.body}`, 'utf8');
    const expected = createHmac('sha256', key).update(bytes).digest('base64');
    const signed = signedHeaders(message, [EXAMPLE.secret]);
    expect(signed['webhook-signature']).toBe(`v1,${expected}`);
  });

  it('cuts the time to whole seconds', () => {
    const message = { ...EXAMPLE.message, sentAt: new Date(1_614_265_330_999) };
    expect(signedHeaders(message, [EXAMPLE.secret])['webhook-timestamp']).toBe('1614265330');
  });
});

describe('a new secret', () => {
  it('is 32 random bytes in base64, and another one each time', () => {
    const secret = newWebhookSecret();
    expect(secret).toMatch(/^whsec_[A-Za-z0-9+/]{43}=$/);
    expect(newWebhookSecret()).not.toBe(secret);
  });
});
