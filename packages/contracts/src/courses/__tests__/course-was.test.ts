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

  it('has the category, and which uploaded picture there was', () => {
    const coverVersion = crypto.randomUUID();
    const was = { category: 'Sales', coverVersion };
    expect(UpdateCourseBody.parse({ coverPhoto: 'desk-forest', was })).toMatchObject({ was });
    const none = { category: null, coverVersion: null };
    expect(UpdateCourseBody.parse({ category: 'Sales', was: none }).was).toEqual(none);
    expect(UpdateCourseBody.safeParse({ title: 'New', was: { coverVersion: 'v1' } }).success).toBe(
      false,
    );
  });

  it('keeps every space of a stored category', () => {
    const was = { category: ' Sales  EU ' };
    expect(UpdateCourseBody.parse({ category: 'Sales', was }).was).toEqual(was);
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
    { kind: 'lti', toolId: crypto.randomUUID(), url: 'https://tool.example.org/start' },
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

  it.each([
    ['https://mine.example.org', 'https://mine.example.org/'],
    [' https://mine.example.org/My file.pdf ', 'https://mine.example.org/My%20file.pdf'],
    ['HTTPS://Mine.Example.org:443/Ok', 'https://mine.example.org/Ok'],
    ['http://mine.example.org:80/a/../b', 'http://mine.example.org/b'],
    ['https://mine.example.org/ok', 'https://mine.example.org/ok'],
  ])('has the address %s as a save stores it', (typed, stored) => {
    const link = (url: string) => ({ kind: 'link', url, completionRule: 'on_open' });
    const video = (url: string) => ({ kind: 'video', url, completionPercent: 80 });
    for (const of of [link, video]) {
      const { was, content } = UpdateCourseBody.parse({
        content: of(typed),
        was: { content: of(typed) },
      });
      expect([was?.content, content]).toMatchObject([{ url: stored }, { url: stored }]);
    }
  });

  it('keeps what is no address, as it is only compared', () => {
    const content = { kind: 'link', url: 'not one', completionRule: 'on_open' };
    expect(UpdateCourseBody.parse({ title: 'New', was: { content } }).was).toEqual({ content });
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

  it('compares an outside tool by its id and address, without accepting a new choice there', () => {
    const content = { kind: 'lti', toolId: crypto.randomUUID() };
    const accepts = (extra: object) =>
      UpdateCourseBody.safeParse({ content, was: { content: { ...content, ...extra } } }).success;
    expect(accepts({})).toBe(false);
    const url = 'https://tool.example.org/start';
    expect(accepts({ url, toolId: 'unknown' })).toBe(false);
    expect(accepts({ url, choiceId: crypto.randomUUID() })).toBe(false);
  });

  it('is no change of its own', () => {
    expect(UpdateCourseBody.safeParse({ was: { title: 'Old' } }).success).toBe(false);
  });

  it('may be a text that would be refused today, as it is only compared', () => {
    const was = { title: 'a'.repeat(300), objectives: ['b'.repeat(300)] };
    expect(UpdateCourseBody.safeParse({ title: 'New', was }).success).toBe(true);
  });

  it('holds nothing that is not compared', () => {
    const was = { inOrder: true };
    expect(UpdateCourseBody.safeParse({ title: 'New', was }).success).toBe(false);
  });
});

describe('whether the course was published when a change to it was begun', () => {
  it('goes with a change, as yes or no, and may be left out', () => {
    const change = { title: 'New', wasPublished: false };
    expect(UpdateCourseBody.parse(change)).toEqual(change);
    expect(UpdateCourseBody.parse({ title: 'New' })).toEqual({ title: 'New' });
    expect(UpdateCourseBody.safeParse({ title: 'New', wasPublished: 'no' }).success).toBe(false);
  });

  it('is no change on its own', () => {
    expect(UpdateCourseBody.safeParse({ wasPublished: true }).success).toBe(false);
  });
});
