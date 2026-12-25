import { describe, expect, it } from 'vitest';
import { AddLibraryItemBody } from '../../library.js';
import { CourseContentInput, ItemContentInput, LINK_ACTIVITIES } from '../content.js';

const link = { kind: 'link', url: 'https://lessons.example.org/1' };
const shown = { ...link, activity: 'video', openIn: 'frame' };
const inLibrary = (content: unknown) =>
  AddLibraryItemBody.safeParse({ title: 'Lesson', content }).success;

describe('what a linked lesson is, and where it opens', () => {
  it.each(LINK_ACTIVITIES)('takes the label %s', (activity) => {
    const content = { ...link, activity };
    expect(ItemContentInput.parse(content)).toEqual({ ...content, completionRule: 'on_confirm' });
    expect(inLibrary(content)).toBe(true);
  });

  it('leaves both out for a plain web page', () => {
    expect(ItemContentInput.parse(link)).toEqual({ ...link, completionRule: 'on_confirm' });
  });

  it('opens in a frame or in a tab', () => {
    expect(ItemContentInput.safeParse(shown).success).toBe(true);
    expect(ItemContentInput.safeParse({ ...shown, openIn: 'tab' }).success).toBe(true);
    expect(inLibrary(shown)).toBe(true);
  });

  it.each([
    ['a label it does not know', { ...link, activity: 'game' }],
    ['a place it does not know', { ...link, openIn: 'window' }],
    ['a frame for an http page', { ...shown, url: 'http://lessons.example.org/1' }],
    ['a frame for a video file', { ...link, kind: 'video', openIn: 'frame' }],
    ['a frame that is done once opened', { ...shown, completionRule: 'on_open' }],
    ['a label for a video file', { ...link, kind: 'video', activity: 'video' }],
  ])('refuses %s', (_name, content) => {
    expect(ItemContentInput.safeParse(content).success).toBe(false);
    expect(inLibrary(content)).toBe(false);
  });

  it.each(LINK_ACTIVITIES)('lets a %s record only where people take part', (activity) => {
    const content = { ...shown, activity, mayRecord: true };
    const may = ['roleplay', 'coach', 'simulation'].includes(activity);
    expect(ItemContentInput.safeParse(content).success).toBe(may);
    expect(inLibrary(content)).toBe(may);
    expect(ItemContentInput.safeParse({ ...content, openIn: 'tab' }).success).toBe(false);
  });

  it('lets no page without a label record', () => {
    const content = { ...link, openIn: 'frame', mayRecord: true };
    expect(ItemContentInput.safeParse(content).success).toBe(false);
  });

  it('is done once opened only in a new tab', () => {
    const content = { ...shown, openIn: 'tab', completionRule: 'on_open' };
    expect(ItemContentInput.parse(content)).toEqual(content);
  });

  it('is not for a whole course', () => {
    expect(CourseContentInput.safeParse(shown).success).toBe(false);
  });
});
