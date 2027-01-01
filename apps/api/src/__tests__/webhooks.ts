import type { lookup } from 'node:dns';

/** A DNS that knows one answer for every name. */
export const leadsTo = (address: string): typeof lookup =>
  ((_host: string, _options: object, done: (error: null, found: object[]) => void) =>
    done(null, [{ address, family: 4 }])) as unknown as typeof lookup;

/** A DNS that knows no name. */
export const unknownName = ((_host: string, _options: object, done: (error: Error) => void) =>
  done(new Error('ENOTFOUND'))) as unknown as typeof lookup;

export const outsideAddress = leadsTo('93.184.215.14');
