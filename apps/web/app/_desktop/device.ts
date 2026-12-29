export type Device = 'app' | 'windows' | 'apple' | 'intel' | 'mac' | 'phone' | 'other';

export function classify(ua: string, touch: number, architecture?: string): Device {
  if (/\bElectron\//i.test(ua)) {
    return 'app';
  }
  if (/Android|iPhone|iPod|iPad|Mobile/i.test(ua) || (/Macintosh/i.test(ua) && touch > 1)) {
    return 'phone';
  }
  if (/Windows/i.test(ua)) {
    return 'windows';
  }
  if (/Macintosh|Mac OS X/i.test(ua)) {
    if (architecture === 'arm') {
      return 'apple';
    }
    return architecture === 'x86' ? 'intel' : 'mac';
  }
  return 'other';
}

// Both chips can report "Intel" in a Mac user agent. Keep both links available.
export async function device() {
  const browser = navigator as Navigator & {
    userAgentData?: {
      getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string }>;
    };
  };
  let arch;
  if (/Macintosh/i.test(browser.userAgent)) {
    arch = await browser.userAgentData
      ?.getHighEntropyValues?.(['architecture'])
      .catch(() => undefined);
  }
  return classify(browser.userAgent, browser.maxTouchPoints, arch?.architecture);
}
