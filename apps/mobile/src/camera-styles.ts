import { StyleSheet } from 'react-native';
import { colors, space } from './tokens';

const cross = { position: 'absolute', width: 18, height: 1.8, borderRadius: 1 } as const;
const frame = { position: 'absolute', width: 54, height: 54, borderColor: colors.gold } as const;
const round = 24;

/** The camera with its frame, and the button that closes a page. */
export const camera = StyleSheet.create({
  corner: {
    position: 'absolute',
    right: 20,
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  start: { right: undefined, left: 20 },
  glass: { borderColor: 'rgba(255, 255, 255, 0.3)', backgroundColor: 'rgba(11, 37, 41, 0.55)' },
  glassHeld: { backgroundColor: colors.night },
  bar: { ...cross, backgroundColor: colors.text },
  barLight: { backgroundColor: colors.white },
  rise: { transform: [{ rotate: '-45deg' }] },
  fall: { transform: [{ rotate: '45deg' }] },
  night: { flex: 1, backgroundColor: colors.night },
  over: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 40,
    padding: space.lg,
  },
  light: {
    color: colors.white,
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowRadius: 12,
    textAlign: 'center',
  },
  frame: { width: 280, height: 280 },
  frameTl: {
    ...frame,
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: round,
  },
  frameTr: {
    ...frame,
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: round,
  },
  frameBl: {
    ...frame,
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: round,
  },
  frameBr: {
    ...frame,
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: round,
  },
});
