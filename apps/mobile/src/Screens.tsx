import { useState } from 'react';
import { Image, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from './Button';
import team from '../assets/team.jpg';
import book from '../assets/icon.png';
import { crop, styles as s } from './tokens';
import { Scanner } from './Scanner';
import { setupAddress } from './address';

declare const process: { env: { EXPO_PUBLIC_LMS_URL?: string } };
const work = setupAddress(process.env.EXPO_PUBLIC_LMS_URL);

type Status = { title: string; icon?: string | null; retry?: () => void };

export function StatusScreen({ title, icon, retry }: Status) {
  const [failed, setFailed] = useState<string>();
  const remote = icon && icon !== failed ? icon : undefined;
  return (
    <SafeAreaView style={s.cover}>
      <ScrollView contentContainerStyle={s.page}>
        <View style={s.center}>
          <Image
            style={s.logo}
            source={remote ? { uri: remote } : book}
            defaultSource={book}
            onError={() => setFailed(remote)}
          />
          <Text accessibilityRole="header" style={[s.title, s.centered]}>
            {title}
          </Text>
        </View>
        {retry && (
          <View style={s.end}>
            <Button label="Try again" onPress={retry} />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

export function FindScreen({ open }: { open: (address: string) => void }) {
  const { width } = useWindowDimensions();
  const [scan, setScan] = useState(false);
  return (
    <ScrollView
      style={s.paper}
      contentContainerStyle={{ flexGrow: 1 }}
      contentInsetAdjustmentBehavior="never"
    >
      <View style={s.photo}>
        <Image source={team} style={crop(width)} />
      </View>
      <SafeAreaView style={{ flexGrow: 1 }} edges={['bottom', 'left', 'right']}>
        <View style={s.page}>
          <Text accessibilityRole="header" style={s.title}>
            Find your LMS
          </Text>
          <Text style={s.copy}>Scan the code in your LMS, or open the link in your invite.</Text>
          <View style={s.end}>
            <Button label="Scan the code" scan onPress={() => setScan(true)} />
            {work && <Button label="Use my work email" secondary onPress={() => open(work)} />}
          </View>
        </View>
      </SafeAreaView>
      {scan && <Scanner open={open} close={() => setScan(false)} />}
    </ScrollView>
  );
}
