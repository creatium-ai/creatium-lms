import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { camera as c } from './camera-styles';
import { styles as s } from './tokens';

type Props = { onPress: () => void; dark?: boolean };

export function CloseButton({ onPress, dark }: Props) {
  const { top } = useSafeAreaInsets();
  const bar = [c.bar, dark && c.barLight];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close"
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        c.corner,
        dark && c.glass,
        dark && c.start,
        { top: top + 12 },
        pressed && (dark ? c.glassHeld : s.held),
      ]}
    >
      <View style={[bar, c.rise]} />
      <View style={[bar, c.fall]} />
    </Pressable>
  );
}
