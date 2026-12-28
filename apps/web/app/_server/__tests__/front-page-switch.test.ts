// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { register } from '../../../instrumentation';
import { checkFrontPageSwitch } from '../front-page-switch';

const saysAt = (value: string) => {
  vi.stubEnv('LMS_FRONT_PAGE', value);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  checkFrontPageSwitch();
  return warn.mock.calls;
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('LMS_FRONT_PAGE at the start of the web app', () => {
  it.each(['True', 'yes', '1'])('is named when it is %s, without the value', (value) => {
    expect(saysAt(value)).toEqual([
      ['LMS_FRONT_PAGE is neither true nor false. It counts as false.'],
    ]);
  });

  it.each(['', 'true', 'false'])('is not named when it is %j', (value) => {
    expect(saysAt(value)).toEqual([]);
  });

  it('is looked at when the server starts', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('LMS_FRONT_PAGE', 'yes');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await register();
    expect(warn).toHaveBeenCalledOnce();
  });
});
