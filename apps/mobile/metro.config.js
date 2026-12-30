/* global module, process, __dirname */
const { getDefaultConfig } = module.require('expo/metro-config');

// Metro only embeds public variables referenced by name in the app bundle.
process.env.EXPO_PUBLIC_LMS_URL = process.env.LMS_URL || '';
module.exports = getDefaultConfig(__dirname);
