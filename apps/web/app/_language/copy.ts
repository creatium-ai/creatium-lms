/** The two places where a language is chosen. */
export const LANGUAGE_COPY = {
  title: 'Language',
  likeCompany: (name: string) => `Same as your company (${name})`,
  companyNote: 'For everyone who has not chosen their own.',
  placeholder: 'Choose a language',
  /** Goes once every area has moved over: see docs/languages.md. */
  partly: 'Only the sign-in pages and some messages are translated so far. The rest is in English.',
  saving: 'Saving…',
  saved: 'Saved.',
  failed: 'It could not be saved. Try again in a moment.',
  unsure: 'No answer came back, so it may not be saved. Reload the page to check.',
  notRead: 'This setting could not be read. Reload to try again.',
};
