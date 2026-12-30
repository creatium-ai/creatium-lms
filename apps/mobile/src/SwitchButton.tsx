import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { styles as s } from './tokens';

type Props = { onPress: () => void; beside?: boolean };

function Arrow({ back }: { back?: boolean }) {
  return (
    <View style={[s.arrow, back && s.back]}>
      <View style={s.shaft} />
      <View style={s.head} />
    </View>
  );
}

/** Opens the way to another LMS. The one in use stays until another one opens. */
export function SwitchButton({ onPress, beside }: Props) {
  return (
    <SafeAreaView style={s.over} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Switch LMS"
        hitSlop={4}
        onPress={onPress}
        style={({ pressed }) => [s.switch, beside && s.beside, pressed && s.held]}
      >
        <Arrow />
        <Arrow back />
      </Pressable>
    </SafeAreaView>
  );
}
