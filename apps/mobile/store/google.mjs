/**
 * Puts a new version in a company's own Google Play account as a DRAFT. It never sends anything for
 * review and never starts a release: a person at the company reads it and presses the button.
 */
const POST = 'POST';
const DRAFT = 'draft';
const BUNDLE = 'application/octet-stream';
const PNG = 'image/png';
/** Google says this where every change goes to review by itself. */
const NO_HOLD = /changesNotSentForReview must not be set/;

const statuses = new Set([DRAFT, 'inProgress', 'halted', 'completed']);

function validTrack(item) {
  if (typeof item?.track !== 'string' || !item.track.trim()) {
    return false;
  }
  const { releases = [] } = item;
  return Array.isArray(releases) && releases.every((release) => statuses.has(release?.status));
}

function tracksOf(response) {
  // Google leaves an empty list out, which is what a brand-new app has.
  const isNew = response?.kind === 'androidpublisher#tracksListResponse' && !('tracks' in response);
  const tracks = isNew ? [] : response?.tracks;
  if (
    !Array.isArray(tracks) ||
    !tracks.every(validTrack) ||
    new Set(tracks.map(({ track }) => track)).size !== tracks.length
  ) {
    throw new Error('Google Play returned an invalid track list.');
  }
  return tracks;
}

const isOut = (track) => (track.releases ?? []).some(({ status }) => status !== DRAFT);

/** Saving the text replaces the whole page of that language, so the company's video goes along. */
async function videoOf(google, edit, language) {
  const response = await google.json('GET', `${edit}/listings`);
  const isNew =
    response?.kind === 'androidpublisher#listingsListResponse' && !('listings' in response);
  const listings = isNew ? [] : response?.listings;
  if (!Array.isArray(listings)) {
    throw new Error('Google Play returned an invalid list of store pages.');
  }
  return listings.find((one) => one?.language === language)?.video;
}

async function fillPage(google, edit, page) {
  const { language, title, short, full, email, website, pictures } = page;
  const listing = `${edit}/listings/${language}`;
  const video = await videoOf(google, edit, language);
  await google.json('PUT', listing, {
    language,
    title,
    shortDescription: short,
    fullDescription: full,
    ...(video && { video }),
  });
  await google.json('PATCH', `${edit}/details`, {
    ...(page.makeDefault === true && { defaultLanguage: language }),
    contactEmail: email,
    ...(website && { contactWebsite: website }),
  });
  for (const [type, files] of Object.entries(pictures)) {
    await google.json('DELETE', `${listing}/${type}`);
    for (const bytes of files) {
      await google.file(`${listing}/${type}`, bytes, PNG);
    }
  }
}

/** The version people have stays. An older draft makes room for the new one, which keeps its notes and priority. */
async function addDraft(google, edit, { tracks, track, versionCode, name }) {
  const before = tracks.find((one) => one.track === track)?.releases ?? [];
  const kept = before.filter(({ status }) => status !== DRAFT);
  const { releaseNotes, inAppUpdatePriority } = before.find((one) => one.status === DRAFT) ?? {};
  const draft = {
    name,
    status: DRAFT,
    versionCodes: [String(versionCode)],
    ...(releaseNotes && { releaseNotes }),
    ...(inAppUpdatePriority && { inAppUpdatePriority }),
  };
  await google.json('PUT', `${edit}/tracks/${track}`, { track, releases: [draft, ...kept] });
}

/**
 * Google refuses the hold for an app that was never released: saving does not send that one for
 * review. For an app people have, a refusal means the opposite, so nothing is saved.
 */
async function save(google, edit, hasPeople) {
  const commit = `${edit}:commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW`;
  try {
    await google.json(POST, `${commit}&changesNotSentForReview=true`);
  } catch (error) {
    if (!NO_HOLD.test(error.message)) {
      throw error;
    }
    if (hasPeople) {
      throw new Error(
        'Google would send these changes for review at once, so nothing was saved. In Play Console, turn on "Managed publishing" or upload this version by hand.',
        { cause: error },
      );
    }
    await google.json(POST, commit);
  }
}

export async function saveDraft(google, { bundle, page, track = 'production', name }) {
  const { id } = await google.json(POST, '', {});
  const edit = `/${encodeURIComponent(id)}`;
  try {
    const tracks = tracksOf(await google.json('GET', `${edit}/tracks`));
    const { versionCode } = await google.file(`${edit}/bundles`, bundle, BUNDLE);
    if (page) {
      await fillPage(google, edit, page);
    }
    await addDraft(google, edit, { tracks, track, versionCode, name });
    await save(google, edit, tracks.some(isOut));
    return versionCode;
  } catch (error) {
    // What was not saved goes away by itself later too, so this may fail quietly.
    await google.json('DELETE', edit).catch(() => null);
    throw error;
  }
}
