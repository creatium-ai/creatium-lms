// Node on Windows keeps a time zone that a test stubbed when the stub is taken away, and the next
// file in the same process gets it. With one set from the start, the stub has one to go back to.
process.env.TZ ??= Intl.DateTimeFormat().resolvedOptions().timeZone;

// `findBy` and `waitFor` give up after one second by default, which a busy runner can take to draw
// a whole screen. A test that passes does not wait any longer for this.
if (typeof document !== 'undefined') {
  const { configure } = await import('@testing-library/react');
  configure({ asyncUtilTimeout: 10_000 });
}

export {};
