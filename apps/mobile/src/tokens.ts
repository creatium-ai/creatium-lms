import { StyleSheet } from 'react-native';

// Desktop background/tokens.css imports desktop/tokens.css. The title,
// photo crop and logo measurements come from the phone drawing.
export const colors = {
  paper: '#FDFBF7',
  home: '#FDF6EC',
  text: '#1A1D1C',
  secondary: '#5B605E',
  action: '#10515A',
  pressed: '#0B3E45',
  border: '#E4DED2',
  white: '#FFFFFF',
};
const space = { xs: 8, lg: 24, gap: 10, brand: 14 };
const body = { fontSize: 15, lineHeight: 21.75, letterSpacing: -0.15 };
const photoHeight = 300;
const icon = 20;
const stroke = (1.8 * icon) / 24;
const edge = icon / 6;
const corner = {
  width: edge + stroke,
  height: edge + stroke,
  borderColor: colors.paper,
  position: 'absolute',
} as const;

export function crop(width: number) {
  const scaled = width * 2.1;
  const height = (scaled * 733) / 1100;
  return { width: scaled, height, top: (photoHeight - height) * 0.6 };
}

export const styles = StyleSheet.create({
  fill: { flex: 1 },
  paper: { flex: 1, backgroundColor: colors.paper },
  home: { flex: 1, backgroundColor: colors.home },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: colors.paper },
  footer: { padding: space.lg },
  page: { flexGrow: 1, padding: space.lg },
  center: { alignItems: 'center', marginVertical: 'auto', gap: space.brand },
  logo: { width: 72, height: 72, borderRadius: 18 },
  title: {
    fontSize: 26,
    lineHeight: 31.2,
    letterSpacing: -0.78,
    fontWeight: '500',
    color: colors.text,
  },
  centered: { textAlign: 'center' },
  copy: { ...body, color: colors.secondary, marginTop: space.xs },
  photo: { height: photoHeight, overflow: 'hidden', alignItems: 'flex-end' },
  end: { marginTop: 'auto', gap: space.gap },
  button: {
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.action,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.gap,
  },
  secondary: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  pressed: { backgroundColor: colors.pressed },
  label: { ...body, fontWeight: '500', color: colors.paper },
  alt: { color: colors.action },
  over: { ...StyleSheet.absoluteFill },
  switch: {
    position: 'absolute',
    top: 0,
    right: 16,
    marginTop: 12,
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  // The site's round account button is 36 wide and 20 from the edge.
  beside: { right: 66 },
  held: { backgroundColor: colors.border },
  arrow: { width: 18, height: 6, justifyContent: 'center' },
  back: { transform: [{ rotate: '180deg' }] },
  shaft: { height: stroke, borderRadius: stroke, backgroundColor: colors.text },
  head: {
    position: 'absolute',
    right: 1,
    width: 6,
    height: 6,
    borderTopWidth: stroke,
    borderRightWidth: stroke,
    borderColor: colors.text,
    transform: [{ rotate: '45deg' }],
  },
  scan: { width: icon, height: icon, justifyContent: 'center', alignItems: 'center' },
  line: {
    width: icon - 2 * edge + stroke,
    height: stroke,
    backgroundColor: colors.paper,
    borderRadius: stroke,
  },
  tl: {
    ...corner,
    top: edge - stroke / 2,
    left: edge - stroke / 2,
    borderTopWidth: stroke,
    borderLeftWidth: stroke,
  },
  tr: {
    ...corner,
    top: edge - stroke / 2,
    right: edge - stroke / 2,
    borderTopWidth: stroke,
    borderRightWidth: stroke,
  },
  bl: {
    ...corner,
    bottom: edge - stroke / 2,
    left: edge - stroke / 2,
    borderBottomWidth: stroke,
    borderLeftWidth: stroke,
  },
  br: {
    ...corner,
    bottom: edge - stroke / 2,
    right: edge - stroke / 2,
    borderBottomWidth: stroke,
    borderRightWidth: stroke,
  },
});
