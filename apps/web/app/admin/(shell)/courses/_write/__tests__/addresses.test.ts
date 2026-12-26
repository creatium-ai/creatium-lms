import { expect, it } from 'vitest';
import { embedOf, framedPart, linkOf, videoOf } from '../addresses';

it.each([
  ['example.org/a', 'https://example.org/a'],
  [' http://example.org ', 'http://example.org/'],
  ['javascript:alert(1)', null],
  ['two words', null],
  ['', null],
])('reads %j as the link %j', (typed, link) => {
  expect(linkOf(typed)).toBe(link);
});

it.each([
  ['youtu.be/abc123DEF45', 'https://youtu.be/abc123DEF45'],
  ['<iframe src="https://player.example.org/1"></iframe>', 'https://player.example.org/1'],
  ['http://example.org/a.mp4', null],
  ['<iframe src="javascript:alert(1)"></iframe>', null],
])('reads %j as the video %j', (typed, video) => {
  expect(videoOf(typed)).toBe(video);
});

it.each([
  ['charts.example.org/1', 'https://charts.example.org/1'],
  [
    '<iframe\nsrc="https://charts.example.org/1?a=1&amp;b=2" allow="camera" onload="alert(1)"></iframe>',
    'https://charts.example.org/1?a=1&b=2',
  ],
  ['http://charts.example.org/1', null],
  ['<script src="https://example.org/a.js"></script>', null],
  ['data:text/html,<b>x</b>', null],
])('reads %j as the embed %j', (typed, address) => {
  expect(embedOf(typed)).toBe(address);
});

it('never takes the address of this very site', () => {
  expect(embedOf('https://lms.example.org/admin', 'https://lms.example.org')).toBeNull();
});

it.each([
  'https://www.youtube.com/watch?v=abc123DEF45',
  'https://player.vimeo.com/video/1',
  'https://example.org/talk.mp4',
])('makes a video of %s', (url) => {
  expect(framedPart(url)).toEqual({ type: 'video', attrs: { url } });
});

it('makes an embed of another site, named after it', () => {
  const url = 'https://www.example.org/chart';
  expect(framedPart(url)).toEqual({ type: 'embed', attrs: { url, title: 'example.org' } });
});
