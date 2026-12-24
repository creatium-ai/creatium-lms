import { describe, expect, it } from 'vitest';
import { frameAddress, tabAddress } from '../embed-address';

const EMBED = 'https://www.youtube.com/embed/';
const PLAYER = `${EMBED}abcDEF123_-`;
const PAGE = 'https://www.youtube.com/watch?v=abcDEF123_-';

describe('what a frame shows', () => {
  it.each([
    [PAGE, PLAYER],
    ['https://youtube.com/watch?list=x&v=abcDEF123_-', PLAYER],
    ['https://m.youtube.com/watch?v=abcDEF123_-', PLAYER],
    ['https://youtu.be/abcDEF123_-?si=shared', PLAYER],
    ['https://www.youtube.com/shorts/abcDEF123_-', PLAYER],
    ['https://www.youtube.com/live/abcDEF123_-', PLAYER],
    [`${PAGE}&t=90`, `${PLAYER}?start=90`],
    [`${PAGE}&t=90s`, `${PLAYER}?start=90`],
    ['https://youtu.be/abcDEF123_-?t=1h2m3s', `${PLAYER}?start=3723`],
    [`${PAGE}&t=soon`, PLAYER],
    [`${PAGE}&t=99999999999999999999999`, PLAYER],
    [`${PAGE}&t=25h`, PLAYER],
  ])('of %s is the player', (address, shown) => {
    expect(frameAddress(address)).toBe(shown);
  });

  it.each([
    `${PLAYER}?rel=0`,
    `${EMBED}videoseries?list=PLabc123`,
    `${EMBED}live_stream?channel=UCabc123`,
    'https://www.youtube.com/watch?v=videoseries',
    'https://www.youtube.com/live/live_stream',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/playlist?list=abcDEF123_-',
    'https://www.youtube.com/@channel',
    'https://youtube.com.example.org/watch?v=abcDEF123_-',
    'https://lessons.example.org/watch?v=abcDEF123_-',
  ])('of %s is the address itself', (address) => {
    expect(frameAddress(address)).toBe(address);
  });
});

describe('what a new tab opens', () => {
  it.each([
    [PLAYER, PAGE],
    [`${PLAYER}?start=90&rel=0`, `${PAGE}&t=90`],
    [`${PLAYER}?start=99999999999999999999999`, PAGE],
    ['https://www.youtube-nocookie.com/embed/abcDEF123_-', PAGE],
    [`${EMBED}videoseries?list=PLabc_1-23`, 'https://www.youtube.com/playlist?list=PLabc_1-23'],
  ])('of the player %s is its page', (address, opened) => {
    expect(tabAddress(address)).toBe(opened);
  });

  it.each([
    PAGE,
    'https://lessons.example.org/embed/abcDEF123_-',
    `${EMBED}live_stream?channel=UCabc123`,
    `${EMBED}videoseries`,
    `${EMBED}videoseries?list=PL%26v%3Dabc`,
  ])('of %s is the address itself', (address) => {
    expect(tabAddress(address)).toBe(address);
  });
});
