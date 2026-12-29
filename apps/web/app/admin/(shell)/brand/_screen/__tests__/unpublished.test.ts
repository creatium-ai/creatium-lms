import { expect, it } from 'vitest';
import { unpublishedWords, type PartOf } from '../unpublished';

const EVERY: PartOf[] = ['theme', 'look', 'icon', 'logo', 'background', 'signIn', 'adminHome'];

it.each([
  [['theme'], '1 change is not live yet', 'Learner theme'],
  [['look'], '1 change is not live yet', 'Color'],
  [['theme', 'logo'], '2 changes are not live yet', 'Learner theme, Logo'],
] as [PartOf[], string, string][])('says what %j have to become live', (parts, title, names) => {
  expect(unpublishedWords(parts)).toEqual({ title, names });
});

it('names the parts in the order they have on the page, however they are sent', () => {
  expect(unpublishedWords(EVERY.toReversed()).names).toBe(
    'Learner theme, Logo, Tab icon, Color, Sign-in page, Learner home, Admin home',
  );
});
