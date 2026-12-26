import assert from 'node:assert/strict';
import test from 'node:test';
import { destination, siteAddress, webUrl } from '../address.mjs';

test('keeps a company path, international names and explicit ports', () => {
  assert.equal(siteAddress('  LEARN.example.org/north/  '), 'https://learn.example.org/north/');
  assert.equal(siteAddress('https://bücher.example:9000'), 'https://xn--bcher-kva.example:9000/');
  assert.equal(siteAddress('localhost:2020/demo'), 'https://localhost:2020/demo');
  assert.equal(siteAddress('https://intranet/learn'), 'https://intranet/learn');
});

test('only a local server may use plain HTTP', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]']) {
    assert.equal(siteAddress('http://' + host + ':4000'), 'http://' + host + ':4000/');
  }
  assert.equal(siteAddress('http://localhost.example'), null);
  assert.equal(siteAddress('http://learn.example.org'), null);
});

test('requires an address without a password, query or fragment', () => {
  for (const value of [
    null,
    123,
    '',
    'some text',
    'https:///',
    'https://',
    'example.org?x=1',
    'https://example.org#code',
    'example.org:70000',
    'https://a:b@example.org',
    'https://a\\b.net',
    'file:///local',
    'data:text/plain,test',
    'abc.example/' + 'a'.repeat(2048),
    '.invalid',
    'https://bad..example',
  ]) {
    assert.equal(siteAddress(value), null);
  }
});

test('isolates company sessions by normalized site address', () => {
  assert.equal(siteAddress('learn.example:443'), siteAddress('https://LEARN.EXAMPLE/'));
  assert.notEqual(siteAddress('learn.example/east'), siteAddress('learn.example/west'));
  assert.notEqual(siteAddress('learn.example:80'), siteAddress('learn.example:8080'));
});

test('compares the origin including the port and rejects non-web links', () => {
  const origin = 'https://learn.example';
  assert.equal(destination(origin, origin + '/course?unit=1#intro'), 'inside');
  assert.equal(destination(origin, origin + ':443/'), 'inside');
  assert.equal(destination(origin, origin + ':8080/'), 'browser');
  assert.equal(destination(origin, origin + '.org'), 'browser');
  for (const link of [
    'data:text/plain,word',
    'file:///file',
    'javascript:1',
    'mailto:a@example.org',
    'http://elsewhere.example',
  ]) {
    assert.equal(destination(origin, link), 'blocked');
    assert.equal(webUrl(link), null);
  }
});
