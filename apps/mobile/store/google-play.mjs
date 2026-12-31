import { readFileSync } from 'node:fs';
import process from 'node:process';
import { saveDraft } from './google.mjs';
import { connect, readKey } from './google-client.mjs';
import { readPage } from './page.mjs';

const { APP_ID, APP_BUNDLE, APP_VERSION, GOOGLE_PLAY_KEY, STORE_PAGE, STORE_TRACK } = process.env;

try {
  if (!/^[a-z]\w*(\.[a-z]\w*)+$/i.test(APP_ID ?? '')) {
    throw new Error('APP_ID is not an app ID, such as org.example.learning.');
  }
  const page = STORE_PAGE ? readPage(STORE_PAGE) : null;
  const google = await connect({ key: readKey(GOOGLE_PLAY_KEY), appId: APP_ID });
  const version = await saveDraft(google, {
    bundle: readFileSync(APP_BUNDLE),
    page,
    track: STORE_TRACK || undefined,
    name: APP_VERSION || undefined,
  });
  process.stdout.write(`Saved as a draft in Google Play: build ${version}. Nothing was sent.\n`);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
