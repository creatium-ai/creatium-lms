import { describe, expect, it } from 'vitest';
import { frameAddress, isVideoPage, playsInFrame, tabAddress } from '../embed-address';

const EMBED = 'https://www.youtube.com/embed/';
const PLAYER = `${EMBED}abcDEF123_-`;
const PAGE = 'https://www.youtube.com/watch?v=abcDEF123_-';

describe('what a frame shows', () => {
  it.each([
    [PAGE, PLAYER],
    ['https://youtube.com/watch?list=x&v=abcDEF123_-', PLAYER],
    ['https://m.youtube.com/watch?v=abcDEF123_-', PLAYER],
    ['https://music.youtube.com/watch?v=abcDEF123_-&si=shared', PLAYER],
    ['https://youtu.be/abcDEF123_-?si=shared', PLAYER],
    ['https://www.youtube.com/shorts/abcDEF123_-', PLAYER],
    ['https://www.youtube.com/live/abcDEF123_-', PLAYER],
    [`${PAGE}&t=90`, `${PLAYER}?start=90`],
    [`${PAGE}&t=90s`, `${PLAYER}?start=90`],
    ['https://youtu.be/abcDEF123_-?t=1h2m3s', `${PLAYER}?start=3723`],
    [`${PAGE}&t=soon`, PLAYER],
    [`${PAGE}&t=99999999999999999999999`, PLAYER],
    [`${PAGE}&t=25h`, PLAYER],
    ['https://vimeo.com/76979871', 'https://player.vimeo.com/video/76979871'],
    ['https://www.vimeo.com/76979871/?share=copy', 'https://player.vimeo.com/video/76979871'],
    ['https://vimeo.com/channels/talks/76979871', 'https://player.vimeo.com/video/76979871'],
    ['https://vimeo.com/76979871/1a2b3c', 'https://player.vimeo.com/video/76979871?h=1a2b3c'],
    ['https://vimeo.com/76979871?h=1a2b3c', 'https://player.vimeo.com/video/76979871?h=1a2b3c'],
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
    'https://player.vimeo.com/video/76979871?h=1a2b',
    'https://vimeo.com/channels/talks',
    'https://vimeo.com/76979871/settings',
    'https://vimeo.com.example.org/76979871',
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

describe('an address that is known to play in a frame', () => {
  it.each([
    ['a video file', 'https://files.example.org/talk.MP4?v=2', true],
    ['a YouTube page', 'https://www.youtube.com/watch?v=abcDEF123_-', true],
    ['a YouTube player', 'https://www.youtube-nocookie.com/embed/abcDEF123_-', true],
    ['a Vimeo page', 'https://vimeo.com/76979871', true],
    ['a Vimeo player', 'https://player.vimeo.com/video/12', true],
    ['a Vimeo channel', 'https://vimeo.com/channels/talks', false],
    ['a YouTube channel', 'https://www.youtube.com/@example', false],
    ['a page of another site', 'https://videos.example.org/embed/12', false],
  ])('%s', (_what, address, plays) => {
    expect(playsInFrame(address)).toBe(plays);
  });
});

describe('the page of a video, which no video player can play', () => {
  it.each([
    PAGE,
    'https://youtu.be/abcDEF123_-?si=shared',
    'https://m.youtube.com/shorts/abcDEF123_-',
    'https://music.youtube.com/watch?v=abcDEF123_-',
    'https://www.youtube.com/playlist?list=abcDEF123_-',
    PLAYER,
    'https://www.youtube-nocookie.com/embed/abcDEF123_-',
    'http://www.youtube.com/watch?v=abcDEF123_-',
    'https://vimeo.com/76979871',
    'https://www.vimeo.com/channels/talks/76979871?share=copy',
    'https://player.vimeo.com/video/76979871?h=1a2b',
  ])('is at %s', (address) => {
    expect(isVideoPage(address)).toBe(true);
  });

  it.each([
    'https://files.example.org/talk.mp4',
    'https://files.example.org/talk.WEBM',
    'https://files.example.org/talk.mp4?X-Signature=ab12&Expires=300',
    'https://files.example.org/download?file=talk.mp4&token=ab12',
    'https://learn.example.org/files/talk',
    'https://player.vimeo.com/external/76979871.hd.mp4?s=ab12',
    'https://player.vimeo.com/progressive_redirect/playback/76979871/rendition/720p?s=ab12',
    'https://vimeo.com.example.org/76979871',
    'https://youtube.com.example.org/watch?v=abcDEF123_-',
    'https://www.youtube.com/',
  ])('is not at %s', (address) => {
    expect(isVideoPage(address)).toBe(false);
  });
});
