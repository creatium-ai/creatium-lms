import type { ExpoConfig } from 'expo/config';
declare const process: { env: Record<string, string | undefined> };

const { APP_NAME, APP_ICON, APP_ID, GOOGLE_SERVICES_JSON } = process.env;
const firebase = GOOGLE_SERVICES_JSON?.trim();
const id = APP_ID || 'org.openlms.yourlms';

export default {
  name: APP_NAME || 'Your LMS',
  slug: 'your-lms',
  version: '0.1.0',
  icon: APP_ICON || './assets/icon.png',
  scheme: 'yourlms',
  updates: { enabled: false },
  ...(firebase && { extra: { alerts: true } }),
  ios: { bundleIdentifier: id, userInterfaceStyle: 'light' },
  android: {
    package: id,
    ...(firebase && { googleServicesFile: firebase }),
    allowBackup: false,
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      ...(firebase ? [] : ['android.permission.VIBRATE', 'android.permission.POST_NOTIFICATIONS']),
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
