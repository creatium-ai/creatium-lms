import { StyleSheet } from 'react-native';

// Desktop background/tokens.css imports desktop/tokens.css. The title,
// photos, spacing and logo measurements come from the phone drawing.
export const colors = {
  paper: '#FDFBF7',
  home: '#FDF6EC',
  heading: '#10454B',
  text: '#1A1D1C',
  secondary: '#4F5452',
  gold: '#F3D28B',
  night: '#0B2529',
  action: '#10515A',
  pressed: '#0B3E45',
  border: 'rgba(16, 69, 75, 0.14)',
  white: '#FFFFFF',
};
export const space = { md: 12, lg: 24, brand: 20 };
const body = { fontSize: 17, lineHeight: 25, letterSpacing: -0.17 };
const icon = 20;
const stroke = (1.8 * icon) / 24;
const edge = icon / 6;
const corner = {
  width: edge + stroke,
  height: edge + stroke,
  borderColor: colors.paper,
  position: 'absolute',
} as const;

/** The photo of the first screen, as high as the phone leaves room for. */
export function photoSize(width: number, height: number) {
  const tall = Math.min((width * 4) / 3, height * 0.6);
  return { width, height: tall };
}

export const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  paper: { flex: 1, backgroundColor: colors.paper },
  tabBack: { alignSelf: 'flex-start', paddingHorizontal: 20, height: 64, justifyContent: 'center' },
  home: { flex: 1, backgroundColor: colors.home },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: colors.paper },

  layer: { ...StyleSheet.absoluteFill },
  office: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  page: { flexGrow: 1, padding: space.lg },
  center: { alignItems: 'center', marginVertical: 'auto', gap: space.brand },
  logo: { width: 88, height: 88, borderRadius: 22 },
  title: {
    fontSize: 36,
    lineHeight: 41,
    letterSpacing: -1.4,
    fontWeight: '500',
    color: colors.heading,
  },
  small: { fontSize: 28, lineHeight: 34, letterSpacing: -0.84 },
  centered: { textAlign: 'center' },
  copy: { ...body, color: colors.secondary, marginTop: space.md },
  photo: { position: 'absolute', top: 0 },
  low: { marginTop: 'auto' },
  end: { marginTop: space.lg + space.md, gap: space.md },
  button: {
    minHeight: 54,
    borderRadius: 12,
    backgroundColor: colors.action,
    backgroundImage: 'linear-gradient(180deg, #1C636B, #10454B)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
  },
  secondary: {
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    backgroundImage: 'none',
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: { backgroundColor: colors.pressed, backgroundImage: 'none' },
  dim: { opacity: 0.85 },
  label: { ...body, fontWeight: '500', color: colors.paper },
  alt: { color: colors.action },
  switch: {
    position: 'absolute',
    right: 16,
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
