# Your app in Google Play

One button builds the app of your company and saves it in your own Google Play account as a **draft**. It never sends anything for review. You read it in Play Console and send it yourself.

## Once

1. Open a developer account at [Google Play Console](https://play.google.com/console) and make the app entry there. Note its app ID.
2. In Google Cloud, make a service account with a JSON key. In Play Console, invite its email address for this app only, with the rights to manage releases and the store page.
3. Make an upload key and keep a copy in a safe place:
   `keytool -genkeypair -keystore upload.jks -storetype PKCS12 -alias upload -keyalg RSA -keysize 2048 -validity 10000`
4. In your own copy of this repository, open **Settings > Environments** and add one named `google-play`. Before you add any secret:
   - Under **Deployment branches and tags**, choose **Selected branches and tags** and add only `main`. Protect `main`, so every change to it is reviewed.
   - Turn on **Required reviewers** and choose who may approve an upload. GitHub offers this on public repositories and on some paid plans.
5. Add three secrets to that environment. Do not add them as repository secrets:
   - `GOOGLE_PLAY_KEY`: the JSON key
   - `UPLOAD_KEYSTORE`: the upload key as base64 (`base64 -w0 upload.jks`)
   - `UPLOAD_KEY_PASSWORD`: its password

Google may ask you to upload the first version by hand. Download the signed `.aab` from the workflow run under **Artifacts**. It stays there for seven days, even if Google refuses the upload.

## Every version

Run **Mobile app to Google Play (draft)** under Actions, from `main`. For an update, find the highest version code ever used for this app across all tracks in Play Console. Enter the next whole number in **Build number**. For example, if the highest code is `29700001`, enter `29700002`. Use digits only, from `1` to `2100000000`.

Leave it blank to use the number of minutes since January 1, 2026 UTC. Use this default only if it exceeds all previous codes or this is your first build.

Then open Play Console, answer what it still asks (content rating, audience, app access) and send it.

## The page in the store

Optional. Point the variable `STORE_PAGE` to a folder, seen from `apps/mobile`, with `page.json`:

```json
{
  "language": "en-US",
  "title": "Harbor Learning",
  "short": "Courses for the crew.",
  "full": "Take your courses anywhere.",
  "email": "help@example.org",
  "website": "https://example.org"
}
```

The listing uses `en-US` if you omit `language`. To change the app's default language too, set `language` and add `"makeDefault": true` to `page.json`.

Pictures beside it: `icon.png` (512 by 512), `feature.png` (1024 by 500) and `phone-1.png`, `phone-2.png` and so on. A kind of picture that is not in the folder stays as it is in the store.
