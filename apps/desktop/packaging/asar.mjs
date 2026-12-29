import { createRequire } from 'node:module';
// Use the archive reader shipped with the pinned builder.
const builder = createRequire(import.meta.resolve('electron-builder'));
export const asar = createRequire(builder.resolve('app-builder-lib'))('@electron/asar');
