import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { styles as s } from './tokens';

type Props = { onPress: () => void; right?: number };

function Arrow({ back }: { back?: boolean }) {
  return (
    <View style={[s.arrow, back && s.back]}>
      <View style={s.shaft} />
      <View style={s.head} />
    </View>
  );
}

/** Opens the way to another LMS. The one in use stays until another one opens. */
export function SwitchButton({ onPress, right }: Props) {
  const { top, right: inset } = useSafeAreaInsets();
  // Phone controls center 34 to 36 points below the safe area.
  const offset = { top: top + (right ? 15 : 12), right: inset + (right ?? 16) };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Switch LMS"
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [s.switch, offset, pressed && s.held]}
    >
      <Arrow />
      <Arrow back />
    </Pressable>
  );
}
