import { Pressable, Text, View } from 'react-native';
import { styles as s } from './tokens';
function ScanIcon() {
  return (
    <View style={s.scan}>
      <View style={s.tl} />
      <View style={s.tr} />
      <View style={s.line} />
      <View style={s.bl} />
      <View style={s.br} />
    </View>
  );
}

type Action = { label: string; onPress: () => void; secondary?: boolean; scan?: boolean };

export function Button({ label, onPress, secondary, scan }: Action) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [s.button, secondary && s.secondary, pressed && s.pressed]}
    >
      {({ pressed }) => (
        <>
          {scan && <ScanIcon />}
          <Text style={[s.label, secondary && !pressed && s.alt]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}
