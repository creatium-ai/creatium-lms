import { expect } from 'vitest';
import { writesRows, type Ask, type TwoOrganisations } from './two-organisations.js';

/** Naming another organisation's thing is answered as naming nothing is, and leaves no trace. */
export async function expectNothingFound(two: TwoOrganisations, one: Ask): Promise<void> {
  for (const { name, own, their, missing } of await two.swapEach(one)) {
    // Or the request proves nothing about this id.
    expect(own.reply, `the caller's own ${name} makes no difference`).not.toEqual(missing.reply);
    expect(their.reply, name).toEqual(missing.reply);
    if (writesRows(one)) {
      expect(their.theirs, name).toEqual(two.theirRows);
      expect(two.pointingAtThem(their.mine), name).toEqual([]);
    }
  }
}
