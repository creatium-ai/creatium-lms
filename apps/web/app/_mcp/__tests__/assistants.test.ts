import { describe, expect, it } from 'vitest';
import { namesOf } from '../assistants.data';

describe('the names of the assistants', () => {
  it.each([
    [['claude', 'chatgpt'], 'Claude or ChatGPT'],
    [['chatgpt', 'claude'], 'ChatGPT or Claude'],
    [['claude'], 'Claude'],
    [['chatgpt'], 'ChatGPT'],
  ] as const)('of %j are said as "%s"', (assistants, said) => {
    expect(namesOf(assistants)).toBe(said);
  });
});
