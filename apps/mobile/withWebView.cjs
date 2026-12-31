/* global module, __dirname */
const { withPodfile, withProjectBuildGradle, withAndroidManifest, AndroidConfig } =
  module.require('expo/config-plugins');
const { join } = module.require('node:path');
const { cpSync, readFileSync, writeFileSync } = module.require('node:fs');
const { android, apple, replace } = module.require('./native.cjs');

const library = join(__dirname, 'node_modules', 'react-native-webview');
const read = (path) => readFileSync(path, 'utf8');

const gradle = `
// LMS WebView sources
project(':react-native-webview') { library ->
    library.plugins.withId('com.android.library') {
        library.androidComponents.finalizeDsl { dsl ->
            def main = dsl.sourceSets.main.java
            def original = library.file('src/main/java')
            main.setSrcDirs((main.srcDirs - original) + rootProject.file('lms-webview'))
        }
    }
}
`;

function androidBuild(config) {
  const root = join(config.modRequest.platformProjectRoot, 'lms-webview');
  cpSync(join(library, 'android/src/main/java'), root, { recursive: true });
  const folder = join(root, 'com/reactnativecommunity/webview');
  android(
    (file) => read(join(folder, file)),
    (file, source) => writeFileSync(join(folder, file), source),
  );
  if (!config.modResults.contents.includes('// LMS WebView sources')) {
    config.modResults.contents += gradle;
  }
  return config;
}

const pods = `
    # LMS WebView sources
    pod = installer.pods_project.targets.find { |t| t.name == 'react-native-webview' }
    impl = pod.source_build_phase.files_references.find { |f| f.path.end_with?('RNCWebViewImpl.m') }
    impl.source_tree = 'SOURCE_ROOT'
    impl.path = '../lms-webview/RNCWebViewImpl.m'
`;

function appleBuild(config) {
  const root = join(config.modRequest.platformProjectRoot, 'lms-webview');
  cpSync(join(library, 'apple'), root, { recursive: true });
  const file = join(root, 'RNCWebViewImpl.m');
  writeFileSync(file, apple(read(file)));
  const podfile = config.modResults.contents;
  if (!podfile.includes('# LMS WebView sources')) {
    config.modResults.contents = replace(podfile, /post_install do \|installer\|/, '$&' + pods);
  }
  return config;
}

// Background messages handled by Firebase use the same channel as Expo.
function notificationChannel(config) {
  const { getMainApplicationOrThrow, addMetaDataItemToMainApplication } = AndroidConfig.Manifest;
  addMetaDataItemToMainApplication(
    getMainApplicationOrThrow(config.modResults),
    'com.google.firebase.messaging.default_notification_channel_id',
    'expo_notifications_fallback_notification_channel',
    'value',
  );
  return config;
}

module.exports = function withWebView(config) {
  if (config.extra?.alerts === true) {
    config = withAndroidManifest(config, notificationChannel);
  }
  return withPodfile(withProjectBuildGradle(config, androidBuild), appleBuild);
};
