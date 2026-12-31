import root from '../../eslint.config.mjs';
import { fileURLToPath, URL } from 'node:url';

// Other workspace projects can be absent in a mobile-only checkout.
const project = fileURLToPath(new URL('./tsconfig.json', import.meta.url));
export default [
  ...root,
  { ignores: ['android/**', 'ios/**', '.expo/**'] },
  { settings: { 'import/resolver': { typescript: { project } } } },
];
