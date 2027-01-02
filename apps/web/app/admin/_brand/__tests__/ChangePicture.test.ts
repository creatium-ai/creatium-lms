// @vitest-environment node
import { contrastRatio, createMakerTheme, hexToRgb, makerThemeOptions } from '@open-lms/maker-ui';
import { expect, it } from 'vitest';
import { STANDARD_LOOK } from '../../../_brand/palette';
import { recolor } from '../../../_brand/recolor';
import { onPicture } from '../ChangePicture';

it.each([STANDARD_LOOK.mainColor, '#FFE600', '#00AEEF', '#808080', '#FFFFFF', '#1F4FD8'])(
  'has words that can be read over a black picture when the main color is %s',
  (mainColor) => {
    const look = { mainColor, accentColor: STANDARD_LOOK.accentColor };
    const theme = createMakerTheme(...((recolor(makerThemeOptions(), look) ?? []) as object[]));
    const { color, background } = onPicture(theme);
    const [, white = '', share = ''] = /(#\w{6}) (\d+)%/i.exec(String(background)) ?? [];
    const ground = hexToRgb(white as `#${string}`).map((part) =>
      Math.round((part * Number(share)) / 100).toString(16),
    );
    expect(contrastRatio(String(color) as `#${string}`, `#${ground.join('')}`)).toBeGreaterThan(
      4.5,
    );
  },
);
