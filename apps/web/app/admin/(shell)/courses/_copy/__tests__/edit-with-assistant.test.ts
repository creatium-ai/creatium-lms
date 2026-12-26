import { describe, expect, it } from 'vitest';
import { exampleFor } from '../edit-with-assistant';

describe('the example of what to ask', () => {
  it.each([
    ['Discovery calls, part 1', 'Make lesson 2 of “Discovery calls, part 1” shorter'],
    ['The “Yes” method', 'Make lesson 2 of “The ‘Yes’ method” shorter'],
    ['The "Yes" method', 'Make lesson 2 of “The ‘Yes’ method” shorter'],
    ['"Yes" ("No")', 'Make lesson 2 of “‘Yes’ (‘No’)” shorter'],
    ['What’s next?', 'Make lesson 2 of “What’s next?” shorter'],
  ])('names the course %s with one pair of quotes around it', (title, said) => {
    expect(exampleFor(title, 5)).toBe(said);
  });

  it('never names a lesson the course does not have', () => {
    expect(exampleFor('Onboarding', 1)).toBe('Make lesson 1 of “Onboarding” shorter');
    expect(exampleFor('Onboarding', 2)).toBe('Make lesson 2 of “Onboarding” shorter');
  });
});
