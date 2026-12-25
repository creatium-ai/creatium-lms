import { expect, it } from 'vitest';
import { linkOf, videoOf } from '../addresses';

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
