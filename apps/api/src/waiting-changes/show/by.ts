import { type By } from '../../draft-courses/by.js';

/** Whoever looks, which is all that showing a change needs. */
export type Reader = Pick<By, 'db' | 'principal'>;
