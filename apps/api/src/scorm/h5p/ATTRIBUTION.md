# The player for H5P content

The API serves the npm package `h5p-standalone` 3.8.2 from the content address, unchanged. It is
MIT, and it holds the H5P core, which is GPL-3.0. We take that as version 3 only, because its source
names no later one. Section 13 of the AGPL allows the two to be combined, and the core keeps its own
license.

- `apps/api/licenses/h5p-player.txt` names every part, with its license and where its source is.
- `apps/api/licenses/GPL-3.0.txt` is the text of the GPL.
- Both are served beside the player, and its page links to them. The fonts bring their own texts.

The H5P core is commit `1b96ce377147` of `h5p/h5p-php-library`. Every file of it in
`vendor/h5p` of h5p-standalone v3.8.2 is the same as there, except `fonts/h5p-hub-publish.woff`,
which that commit no longer has.

With another version of the package, check these lists against its files again. Its install script
never runs here: see `ignoredBuiltDependencies` in `pnpm-workspace.yaml`.
