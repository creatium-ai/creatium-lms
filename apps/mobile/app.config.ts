import type { ExpoConfig } from 'expo/config';
declare const process: { env: Record<string, string | undefined> };

const { APP_NAME, APP_ICON, APP_ID, APP_VERSION, APP_BUILD } = process.env;
const id = APP_ID || 'org.openlms.yourlms';

export default {
  name: APP_NAME || 'Your LMS',
  slug: 'your-lms',
  version: APP_VERSION || '0.1.0',
  icon: APP_ICON || './assets/icon.png',
  scheme: 'yourlms',
  updates: { enabled: false },
  ios: { bundleIdentifier: id, userInterfaceStyle: 'light' },
  android: {
    package: id,
    versionCode: Number(APP_BUILD || 1),
    allowBackup: false,
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.VIBRATE',
    ],
  },
  plugins: [
    ['./withWebView.cjs'],
    [
      'expo-camera',
      {
        cameraPermission: 'Use the camera to scan your LMS code and take part in lessons.',
        microphonePermission: 'Use the microphone to speak in lessons.',
      },
    ],
  ],
} satisfies ExpoConfig;
