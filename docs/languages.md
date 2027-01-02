# Languages

The pages are in English. Turn on Spanish with one setting of the web app, then start it again:

```
LMS_LANGUAGES=en,es
```

With Helm it is `learner.languages`. English is always there, and a code the LMS does not know is
passed over. With one language nothing about languages shows.

- An admin chooses the language of the company under **Settings**, **Company name**.
- Each person may choose their own in their settings. It goes before the language of the company.
- Signed out, a browser keeps the language it showed last. Before that it is the one of the company
  whose address this is, else English.

**What is translated so far:** the pages to sign in, sign out and choose an LMS, and the messages for
a page that is not there or that could not open. The rest is in English. So are the password page of
Keycloak and all emails.

Course names, lessons and everything else people wrote stay as they wrote it. So do `LMS_NAME`,
`LMS_SIGN_IN_TITLE` and `LMS_SIGN_IN_TEXT`.

## For who works on the code

The texts of an area are in its `copy.ts`, in English. The same texts in Spanish are beside it in
`copy.es.ts`, and `words.ts` joins them. A text that is missing in one language fails the type check.

| Where                   | How                                  |
| ----------------------- | ------------------------------------ |
| A client component      | `const C = useTexts(ENTRY_WORDS)`    |
| The server, a tab title | `await pageTexts(ENTRY_WORDS)`       |
| A number in a sentence  | The text is a function of the number |

For a new language, add its code to `APP_LANGUAGES` in `packages/contracts/src/languages.ts` and its
name and direction to `apps/web/app/_language/languages.ts`. The type check then names each file that
needs its texts.
