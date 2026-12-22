const {
  withAndroidStyles,
  withDangerousMod,
  withMainActivity,
} = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Android 16 (targetSdk 35+) makes edge-to-edge mandatory and ignores the old
 * bar-colour parameters. Expo's default SystemBars plugin still writes
 * `android:statusBarColor` and `android:navigationBarColor` into AppTheme, and
 * the generated MainActivity does not enable edge-to-edge itself. This plugin
 * removes those deprecated style items and calls
 * `WindowCompat.enableEdgeToEdge(window)` in MainActivity.
 *
 * Use androidx.core, not androidx.activity.enableEdgeToEdge(): react-android
 * pulls appcompat 1.7, which resolves androidx.activity 1.7.0, and that version
 * has no enableEdgeToEdge extension. androidx.core 1.17.0 comes on the app
 * compile classpath as an `api` dependency of expo-modules-core.
 *
 * Do not add `android.edgeToEdgeEnabled` to app.json: Expo SDK 58 warns that
 * the option is gone because edge-to-edge is always on.
 */
const DEPRECATED_SYSTEM_BAR_ITEMS = new Set([
  'android:statusBarColor',
  'android:navigationBarColor',
  'android:navigationBarDividerColor',
  'android:windowOptOutEdgeToEdgeEnforcement',
]);

/**
 * The prebuild template adds package-wide keeps for Reanimated and React
 * Native's TurboModule classes. Both libraries ship their own consumer rules,
 * so these template lines only block optimization. Remove them and keep only
 * the targeted app rules supplied through expo-build-properties.
 */
const TEMPLATE_BROAD_RULES = new Set([
  '-keep class com.swmansion.reanimated.** { *; }',
  '-keep class com.facebook.react.turbomodule.** { *; }',
  '-keep class com.facebook.react.fabric.** { *; }',
]);

function stripDeprecatedSystemBarStyles(config) {
  return withAndroidStyles(config, (configWithStyles) => {
    const resources = configWithStyles.modResults.resources;

    for (const style of resources.style ?? []) {
      if (!Array.isArray(style.item)) continue;
      style.item = style.item.filter(
        (entry) => !DEPRECATED_SYSTEM_BAR_ITEMS.has(entry.$?.name),
      );
    }

    return configWithStyles;
  });
}

function injectEnableEdgeToEdge(config) {
  return withMainActivity(config, (configWithActivity) => {
    const modResults = configWithActivity.modResults;
    let contents = modResults.contents;

    if (!contents.includes('WindowCompat.enableEdgeToEdge(')) {
      if (!/^import androidx\.core\.view\.WindowCompat$/m.test(contents)) {
        contents = contents.replace(
          /(^package [^\r\n]+\r?\n\r?\n)/m,
          '$1import androidx.core.view.WindowCompat\n',
        );
      }

      const onCreate =
        /(override fun onCreate\(savedInstanceState: Bundle\?\) \{\r?\n)/;
      if (!onCreate.test(contents)) {
        throw new Error(
          '[withAndroidEdgeToEdge] Could not find MainActivity.onCreate(Bundle) to enable edge-to-edge.',
        );
      }

      contents = contents.replace(
        onCreate,
        '$1    WindowCompat.enableEdgeToEdge(window)\n',
      );
    }

    modResults.contents = contents;
    return configWithActivity;
  });
}

function cleanGeneratedProguardRules(config) {
  return withDangerousMod(config, [
    'android',
    async (configWithMod) => {
      const file = path.join(
        configWithMod.modRequest.platformProjectRoot,
        'app',
        'proguard-rules.pro',
      );
      const contents = await fs.promises.readFile(file, 'utf8');
      const cleaned = contents
        .split(/\r?\n/)
        .filter((line) => {
          const trimmed = line.trim();
          if (TEMPLATE_BROAD_RULES.has(trimmed)) return false;
          if (trimmed === '# react-native-reanimated') return false;
          if (/^-(dontoptimize|dontshrink)\b/.test(trimmed)) return false;
          return true;
        })
        .join('\n');

      if (/-keep\s+class\s+\*\*\s*\{\s*\*;\s*\}/.test(cleaned)) {
        throw new Error(
          '[withAndroidEdgeToEdge] A blanket -keep class ** { *; } rule would disable R8 optimization.',
        );
      }

      await fs.promises.writeFile(file, cleaned);
      return configWithMod;
    },
  ]);
}

module.exports = function withAndroidEdgeToEdge(config) {
  config = stripDeprecatedSystemBarStyles(config);
  config = injectEnableEdgeToEdge(config);
  config = cleanGeneratedProguardRules(config);
  return config;
};
