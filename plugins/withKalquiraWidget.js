const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Wires the Android-only Kalquira practice widget into every prebuild.
 *
 * `android/` is regenerated (CNG), so the receiver, the AppWidgetProvider
 * metadata and the RemoteViews resources cannot be hand-edited there. This
 * plugin copies the XML from `widget/android/res` into the generated project
 * and declares the receiver in the app manifest, keeping CI builds clean.
 */
const PROVIDER = 'com.kalquira.widget.KalquiraWidgetProvider';
const WIDGET_INFO = '@xml/kalquira_widget_info';
const UPDATE_ACTION = 'android.appwidget.action.APPWIDGET_UPDATE';
const RECEIVER_LABEL = '@string/kalquira_widget_name';

function copyDirectory(source, target) {
  if (!fs.existsSync(source)) {
    throw new Error(
      `[withKalquiraWidget] Missing widget resources at ${source}. ` +
        'Restore widget/android/res before running prebuild.',
    );
  }

  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) {
      copyDirectory(from, to);
    } else {
      fs.copyFileSync(from, to);
    }
  }
}

function withWidgetResources(config) {
  return withDangerousMod(config, [
    'android',
    async (configWithMods) => {
      const projectRoot = configWithMods.modRequest.projectRoot;
      const androidRoot = configWithMods.modRequest.platformProjectRoot;
      copyDirectory(
        path.join(projectRoot, 'widget', 'android', 'res'),
        path.join(androidRoot, 'app', 'src', 'main', 'res'),
      );
      return configWithMods;
    },
  ]);
}

function withWidgetReceiver(config) {
  return withAndroidManifest(config, (configWithManifest) => {
    const manifest = configWithManifest.modResults.manifest;
    const application = manifest.application?.[0];

    if (!application) {
      throw new Error('[withKalquiraWidget] AndroidManifest has no <application> element.');
    }

    const receiver = {
      $: {
        'android:name': PROVIDER,
        'android:label': RECEIVER_LABEL,
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          action: [
            {
              $: { 'android:name': UPDATE_ACTION },
            },
          ],
        },
      ],
      'meta-data': [
        {
          $: {
            'android:name': 'android.appwidget.provider',
            'android:resource': WIDGET_INFO,
          },
        },
      ],
    };

    // Replace any earlier declaration so a second prebuild is idempotent.
    const others = (application.receiver ?? []).filter(
      (entry) => entry.$?.['android:name'] !== PROVIDER,
    );
    application.receiver = [...others, receiver];

    return configWithManifest;
  });
}

module.exports = function withKalquiraWidget(config) {
  return withWidgetReceiver(withWidgetResources(config));
};
