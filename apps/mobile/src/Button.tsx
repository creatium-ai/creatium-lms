import { Pressable, Text, View } from 'react-native';
import { styles as s } from './tokens';
import { useBrand } from './brand';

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
  const { fill, pressed: down, words } = useBrand();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        secondary ? s.secondary : fill,
        pressed && ((!secondary && down) || s.pressed),
      ]}
    >
      {({ pressed }) => (
        <>
          {scan && <ScanIcon />}
          <Text style={[s.label, secondary && !pressed && [s.alt, words]]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}
