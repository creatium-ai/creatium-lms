import { describe, expect, it } from 'vitest';
import { UpdateCourseBody } from '../course.js';

describe('what a course was when a change to it was begun', () => {
  it('goes with a change, and each field may be left out', () => {
    const was = { title: 'Old', description: null, objectives: ['One'] };
    expect(UpdateCourseBody.parse({ title: 'New', was })).toEqual({ title: 'New', was });
    expect(UpdateCourseBody.parse({ title: 'New', was: { title: 'Old' } }).was).toEqual({
      title: 'Old',
    });
  });

  it('is trimmed as the change is', () => {
    const was = {
      title: ' Old ',
      description: ' About\n',
      objectives: [' One ', ''],
    };
    expect(UpdateCourseBody.parse({ title: 'New', was }).was).toEqual({
      title: 'Old',
      description: 'About',
      objectives: ['One'],
    });
  });

  it.each([
    { kind: 'link', url: 'https://a.example.org/', completionRule: 'on_open' },
    { kind: 'video', completionPercent: 80, durationSeconds: null },
    {
      kind: 'video',
      url: 'https://a.example.org/v.mp4',
      completionPercent: 80,
      durationSeconds: 9,
    },
    {
      kind: 'video',
      videoId: '66666666-6666-4666-8666-6666666666ab',
      completionPercent: 80,
      durationSeconds: null,
    },
    null,
  ])('holds what a course opened, an uploaded file without an address: %j', (content) => {
    const change = { content: { kind: 'video', completionPercent: 90 }, was: { content } };
    expect(UpdateCourseBody.parse(change).was).toEqual({ content });
  });

  it('reads the id of a file in either case, and refuses what is none', () => {
    const was = (videoId: string) =>
      UpdateCourseBody.safeParse({
        title: 'New',
        was: { content: { kind: 'video', videoId, completionPercent: 80 } },
      });
    const id = '66666666-6666-4666-8666-6666666666ab';
    expect(was(id.toUpperCase()).data?.was).toMatchObject({ content: { videoId: id } });
    expect(was('a.mp4').success).toBe(false);
  });

  it('is no change of its own', () => {
    expect(UpdateCourseBody.safeParse({ was: { title: 'Old' } }).success).toBe(false);
  });

  it('may be a text that would be refused today, as it is only compared', () => {
    const was = { title: 'a'.repeat(300), objectives: ['b'.repeat(300)] };
    expect(UpdateCourseBody.safeParse({ title: 'New', was }).success).toBe(true);
  });

  it('holds nothing that is not compared', () => {
    const was = { category: 'Sales' };
    expect(UpdateCourseBody.safeParse({ title: 'New', was }).success).toBe(false);
  });
});
