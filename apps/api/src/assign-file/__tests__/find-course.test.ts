import { describe, expect, it } from 'vitest';
import { courseFinder } from '../find-course.js';

const ID = '3f0a7d6f-5c1e-4c8e-9a51-0c2b4e8f1a90';
const OTHER = '4f0a7d6f-5c1e-4c8e-9a51-0c2b4e8f1a90';
const course = (id: string, title: string) => ({ id, title, published: true });

const fire = course(ID, 'Fire safety');
const find = courseFinder([
  fire,
  course(OTHER, 'Twice'),
  course(crypto.randomUUID(), 'twice'),
  course(crypto.randomUUID(), 'Café'),
]);

describe('finding a course', () => {
  it.each([
    'Fire safety',
    'FIRE  safety ',
    ID,
    ID.toUpperCase(),
    `https://learn.example.org/admin/courses/${ID}`,
    `https://learn.example.org/admin/courses/${ID}?tab=people`,
    `http://localhost:3000/courses/${ID}/`,
    `https://learn.example.org/courses/${ID}#top`,
    `https://learn.example.org/courses/${ID}?next=/courses/${OTHER}`,
    `https://learn.example.org/courses/${ID}#/courses/${OTHER}`,
  ])('by %s', (typed) => {
    expect(find(typed)).toBe(fire);
  });

  it('does not tell two spellings of an accent apart', () => {
    expect(find('Cafe\u0301')).toMatchObject({ title: 'Café' });
  });

  it('does not choose between two with one title, and takes the address of either', () => {
    expect(find('Twice')).toBe('ambiguous_course');
    expect(find(`https://learn.example.org/admin/courses/${OTHER}`)).toMatchObject({ id: OTHER });
  });

  it.each([
    'Fire',
    `x${ID}`,
    crypto.randomUUID(),
    `https://learn.example.org/admin/people/${ID}`,
    `https://learn.example.org/courses/${ID}0`,
    `https://learn.example.org/sign-in?next=/courses/${ID}`,
    `ftp://learn.example.org/courses/${ID}`,
    'https://',
  ])('not by %s', (typed) => {
    expect(find(typed)).toBe('unknown_course');
  });

  it('takes a title that looks like an id for a title', () => {
    const odd = course(crypto.randomUUID(), ID);
    expect(courseFinder([fire, odd])(ID)).toBe(odd);
  });
});
