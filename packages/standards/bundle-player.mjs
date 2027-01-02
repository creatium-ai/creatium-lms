import { build } from 'esbuild';

/** The page around SCORM content, and the one that plays H5P content inside it. */
const PAGES = {
  'dist/scorm/player/boot.js': 'dist/scorm-player.js',
  'dist/h5p/boot.js': 'dist/h5p-results.js',
};

// A page loads its script over the learner's connection. Module by module, each one is only found
// once the one before it is there, so a slow connection pays for every level of them.
for (const [entry, outfile] of Object.entries(PAGES)) {
  const { metafile } = await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2022',
    // A package in the page is a mistake: left out of the bundle, it is found below.
    packages: 'external',
    metafile: true,
    logLevel: 'warning',
  });

  const missing = Object.values(metafile.outputs).flatMap(({ imports }) => imports);
  if (missing.length > 0) {
    throw new Error(`${outfile} cannot load ${missing.map(({ path }) => path).join(', ')}`);
  }
}
