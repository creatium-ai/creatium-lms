import { controlSkin } from './controls';
import { pageSkin } from './pages';
import { shellSkin } from './shell';
import { surfaceSkin } from './surfaces';
import * as tokens from './tokens';

/**
 * How the admin area looks, over Maker's theme. The learner area does not load it: the two share
 * their components and are meant to look different. An organization's colors repaint it.
 */
export const ADMIN_LOOK = {
  palette: tokens.palette,
  typography: tokens.typography,
  maker: { ...tokens.maker, skin: { ...shellSkin, ...controlSkin, ...surfaceSkin, ...pageSkin } },
};
