import { useEffect, useState } from 'react';
import {
  BackHandler,
  Image,
  Modal,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from './Button';
import team from '../assets/team.jpg';
import book from '../assets/icon.png';
import { crop, styles as s } from './tokens';
import { Scanner } from './Scanner';
import { SwitchButton } from './SwitchButton';

type Status = { title: string; icon?: string | null; retry?: () => void; change?: () => void };

export function StatusScreen({ title, icon, retry, change }: Status) {
  const [failed, setFailed] = useState<string>();
  const remote = icon && icon !== failed ? icon : undefined;
  return (
    <SafeAreaView style={s.cover}>
      <ScrollView contentContainerStyle={s.page}>
        <View style={s.center}>
          <Image
            style={s.logo}
            source={remote ? { uri: remote } : book}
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
      {change && <SwitchButton onPress={change} />}
    </SafeAreaView>
  );
}

type Confirm = { address: string; answer: (open: boolean) => void };

export function ConfirmScreen({ address, answer }: Confirm) {
  return (
    <Modal visible onRequestClose={() => answer(false)}>
      <SafeAreaView style={s.paper}>
        <ScrollView contentContainerStyle={s.page}>
          <View style={s.center}>
            <Text accessibilityRole="header" style={s.title}>
              Open this LMS?
            </Text>
            <Text selectable style={[s.copy, s.centered]}>
              {address}
            </Text>
          </View>
          <View style={s.end}>
            <Button label="Open" onPress={() => answer(true)} />
            <Button label="Cancel" secondary onPress={() => answer(false)} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

type Find = { work: string | null; open: (address: string) => void; close?: () => void };

/** To another LMS. Going back changes nothing. */
export function SwitchScreen({ close, ...find }: Find & { close: () => void }) {
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => listener.remove();
  }, [close]);
  return (
    <View style={s.cover} accessibilityViewIsModal>
      <FindScreen {...find} close={close} />
    </View>
  );
}

export function FindScreen({ work, open, close }: Find) {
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
            {close ? 'Switch LMS' : 'Find your LMS'}
          </Text>
          <Text style={s.copy}>
            Scan the code from your company, or open the link they gave you.
          </Text>
          <View style={s.end}>
            <Button label="Scan the code" scan onPress={() => setScan(true)} />
            {work && <Button label="Use my work email" secondary onPress={() => open(work)} />}
            {close && <Button label="Cancel" secondary onPress={close} />}
          </View>
        </View>
      </SafeAreaView>
      {scan && <Scanner open={open} close={() => setScan(false)} />}
    </ScrollView>
  );
}
