import { useEffect, useState, type ReactNode } from 'react';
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
import office from '../assets/office.webp';
import team from '../assets/team.webp';
import book from '../assets/icon.png';
import { photoSize, styles as s } from './tokens';
import { failure } from './navigation';
import { Scanner } from './Scanner';
import { SwitchButton } from './SwitchButton';

const heading = 'header';

/** The office stands very faint behind every screen of the app, as it does on the web. */
function Ground({ children }: { children: ReactNode }) {
  return (
    <View style={s.paper}>
      <Image source={office} style={s.office} resizeMode="cover" accessible={false} />
      {children}
    </View>
  );
}

type Status = {
  title: string;
  icon?: string | null;
  color?: string;
  retry?: () => void;
  signOut?: () => void;
  /** Back to the LMS that is still open under this one. */
  leave?: () => void;
  change?: () => void;
};

export function StatusScreen({ title, icon, color, retry, signOut, leave, change }: Status) {
  const [failed, setFailed] = useState<string>();
  const remote = icon && icon !== failed ? icon : undefined;
  return (
    <View style={s.cover}>
      <Ground>
        <SafeAreaView style={s.fill}>
          <ScrollView contentContainerStyle={s.page}>
            <View style={s.center}>
              <Image
                style={s.logo}
                source={remote ? { uri: remote } : book}
                onError={() => setFailed(remote)}
              />
              <Text
                accessibilityRole={heading}
                style={[s.title, s.small, s.centered, color && { color }]}
              >
                {title}
              </Text>
            </View>
            <StatusActions retry={retry} signOut={signOut} leave={leave} />
          </ScrollView>
        </SafeAreaView>
      </Ground>
      {change && <SwitchButton onPress={change} />}
    </View>
  );
}

function StatusActions({ retry, signOut, leave }: Pick<Status, 'retry' | 'signOut' | 'leave'>) {
  if (!retry && !signOut) {
    return null;
  }
  return (
    <View style={s.end}>
      {signOut && <Button label="Use another account" onPress={signOut} />}
      {retry && <Button label="Try again" onPress={retry} />}
      {leave && <Button label="Go back" secondary onPress={leave} />}
    </View>
  );
}

type Confirm = { address: string; answer: (open: boolean) => void };

export function ConfirmScreen({ address, answer }: Confirm) {
  return (
    <Modal visible onRequestClose={() => answer(false)}>
      <Ground>
        <SafeAreaView style={s.fill}>
          <ScrollView contentContainerStyle={s.page}>
            <View style={s.center}>
              <Text accessibilityRole={heading} style={[s.title, s.small, s.centered]}>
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
      </Ground>
    </Modal>
  );
}

type Find = {
  work: string | null;
  open: (address: string) => void;
  close?: () => void;
  offline?: boolean;
};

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

export function FindScreen({ work, open, close, offline }: Find) {
  const { width, height } = useWindowDimensions();
  const [scan, setScan] = useState(false);
  const photo = photoSize(width, height);
  return (
    <Ground>
      <ScrollView contentContainerStyle={s.grow} contentInsetAdjustmentBehavior="never">
        <Image source={team} style={[s.photo, photo]} resizeMode="cover" accessible={false} />
        <SafeAreaView style={s.grow} edges={['bottom', 'left', 'right']}>
          <View style={[s.page, { paddingTop: photo.height * 0.96 }]}>
            <View style={s.low}>
              <Text accessibilityRole={heading} style={s.title}>
                {close ? 'Switch LMS' : 'Find your LMS'}
              </Text>
              <Text style={s.copy}>
                {offline
                  ? failure(true)
                  : 'Scan the code in your LMS, or open the link they gave you.'}
              </Text>
            </View>
            <View style={s.end}>
              {!offline && <Button label="Scan the code" scan onPress={() => setScan(true)} />}
              {!offline && work && (
                <Button label="Use my work email" secondary onPress={() => open(work)} />
              )}
              {close && <Button label="Cancel" secondary onPress={close} />}
            </View>
          </View>
        </SafeAreaView>
      </ScrollView>
      {!offline && scan && <Scanner open={open} close={() => setScan(false)} />}
    </Ground>
  );
}
