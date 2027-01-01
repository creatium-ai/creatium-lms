import { describe, expect, it } from 'vitest';
import { CORRECTION_COPY as C } from '../correction-copy';
import { checkCorrection } from '../correction-draft';

describe('a correction as it was typed', () => {
  it('is sent with its score, and with the reason as one line', () => {
    const draft = { score: ' 85 ', reason: ' Marked\nagain\u0000 ' };
    expect(checkCorrection(draft, false)).toEqual({
      ok: true,
      sent: { score: 85, reason: 'Marked again' },
    });
  });

  it('takes the last one back without a score', () => {
    expect(checkCorrection({ score: 'x', reason: 'A slip' }, true)).toEqual({
      ok: true,
      sent: { score: null, reason: 'A slip' },
    });
  });

  it.each(['', '101', '8.5', '-1', 'ten'])('is not sent with the score "%s"', (score) => {
    const checked = checkCorrection({ score, reason: '' }, false);
    expect(checked).toEqual({
      ok: false,
      errors: { score: C.scoreWrong, reason: C.reasonMissing },
    });
  });
});
