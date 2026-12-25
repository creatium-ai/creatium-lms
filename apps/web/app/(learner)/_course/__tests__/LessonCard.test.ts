import { describe, expect, it } from 'vitest';
import { watchedText } from '../LessonCard';

describe('how much of a video has played', () => {
  it.each<[string, number, number | null, string]>([
    ['whole minutes of a short video', 0.5, 480, '4 of 8 min'],
    ['rounded down', 0.49, 480, '3 of 8 min'],
    ['less than a minute', 0.05, 480, '24 s of 8 min'],
    ['a video of seconds', 0.5, 30, '15 s of 30 s'],
    ['a video over an hour', 0.5, 5400, '45 min of 1 h 30 min'],
    ['no length known', 0.4, null, '40%'],
    ['a part that would read as all of it', 0.97, 500, '97%'],
    ['less than a second', 0.01, 30, '1%'],
  ])('%s', (_name, share, duration, text) => {
    expect(watchedText(share, duration)).toBe(text);
  });
});
