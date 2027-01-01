import { dayText } from '../_policies/copy';

export const MINE = 'Badges';

/** The day it was given. */
export const givenOn = (at: string): string => `Given ${dayText(at)}`;
