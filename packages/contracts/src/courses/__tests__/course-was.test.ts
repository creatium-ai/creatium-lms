import { describe, expect, it } from 'vitest';
import { UpdateCourseBody } from '../course.js';

describe('what a course was when a change to it was begun', () => {
  it('goes with a change, and each field may be left out', () => {
    const was = { title: 'Old', description: null, objectives: ['One'], category: null };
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
      category: ' ',
    };
    expect(UpdateCourseBody.parse({ title: 'New', was }).was).toEqual({
      title: 'Old',
      description: 'About',
      objectives: ['One'],
      category: '',
    });
  });

  it('is no change of its own', () => {
    expect(UpdateCourseBody.safeParse({ was: { title: 'Old' } }).success).toBe(false);
  });

  it('may be a text that would be refused today, as it is only compared', () => {
    const was = { title: 'a'.repeat(300), category: 'Two\nlines' };
    expect(UpdateCourseBody.safeParse({ title: 'New', was }).success).toBe(true);
  });

  it('holds nothing that is not compared', () => {
    const was = { published: true };
    expect(UpdateCourseBody.safeParse({ title: 'New', was }).success).toBe(false);
  });
});
