import { describe, expect, it } from 'vitest';
import { videoPlace } from '../video-place';

const OWN = 'https://learn.example.org';
const at = (address: string) => videoPlace(address, OWN);
const TUBE = 'https://www.youtube-nocookie.com/embed/abc123DEF45';

describe('where a video is played', () => {
  it.each([
    ['https://www.youtube.com/watch?v=abc123DEF45&list=x', TUBE],
    ['https://youtu.be/abc123DEF45?t=1m30s', `${TUBE}?start=90`],
    ['https://m.youtube.com/watch?v=abc123DEF45&t=42', `${TUBE}?start=42`],
    ['https://music.youtube.com/watch?v=abc123DEF45', TUBE],
    ['https://www.youtube.com/shorts/abc123DEF45', TUBE],
    ['https://www.youtube.com/embed/abc123DEF45', TUBE],
    ['https://vimeo.com/123456789', 'https://player.vimeo.com/video/123456789'],
    ['https://vimeo.com/123456789/abcdef12', 'https://player.vimeo.com/video/123456789?h=abcdef12'],
  ])('plays %s in its own player', (address, src) => {
    expect(at(address)).toEqual({ kind: 'frame', src, isPlayer: true });
  });

  it('plays a file with the browser, and frames any other site as it is', () => {
    expect(at('https://example.org/talk.mp4?x=1')).toMatchObject({ kind: 'file' });
    expect(at('https://videos.example.org/v/1')).toEqual({
      kind: 'frame',
      src: 'https://videos.example.org/v/1',
      isPlayer: false,
    });
  });

  it.each([
    'http://example.org/talk.mp4',
    'javascript:alert(1)',
    `${OWN}/admin`,
    'data:text/html,x',
    '',
  ])('does not show %j', (address) => {
    expect(at(address)).toEqual({ kind: 'none' });
  });
});
