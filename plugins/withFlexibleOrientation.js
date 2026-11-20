const { withAndroidManifest } = require('expo/config-plugins');

const PORTRAIT_FEATURE = 'android.hardware.screen.portrait';

/**
 * Lets the app follow the device rotation and stay installable on landscape
 * devices (tablets, TVs).
 *
 * `orientation: "default"` already writes `android:screenOrientation="unspecified"`;
 * this plugin also declares portrait support as optional, which the Expo config
 * has no field for, so Android and Play do not treat a missing portrait screen
 * as a reason to hide the app.
 */
module.exports = function withFlexibleOrientation(config) {
  return withAndroidManifest(config, configWithManifest => {
    const manifest = configWithManifest.modResults.manifest;
    const application = manifest.application?.[0] ?? {};

    for (const activity of application.activity ?? []) {
      const name = String(activity.$?.['android:name'] ?? '');
      if (name.endsWith('MainActivity')) {
        activity.$['android:screenOrientation'] = 'unspecified';
      }
    }

    manifest['uses-feature'] = manifest['uses-feature'] ?? [];
    const existing = manifest['uses-feature'].find(
      feature => feature.$?.['android:name'] === PORTRAIT_FEATURE,
    );

    if (existing) {
      existing.$['android:required'] = 'false';
    } else {
      manifest['uses-feature'].push({
        $: { 'android:name': PORTRAIT_FEATURE, 'android:required': 'false' },
      });
    }

    return configWithManifest;
  });
};
