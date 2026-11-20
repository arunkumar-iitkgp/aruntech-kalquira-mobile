const {
  withAndroidColors,
  withAndroidManifest,
  withAndroidStyles,
} = require('expo/config-plugins');

/** Matches `colors.bg` in src/theme.ts, so the launch window is the app itself. */
const APP_BACKGROUND = '#FBF1E0';
const BRAND = '#6E4C9E';
const ICON_BACKGROUND = '#EFE5F8';
const SPLASH_STYLE = 'Theme.App.SplashScreen';

const setColor = (resources, name, value) => {
  const entry = (resources.color ?? []).find(item => item.$?.name === name);
  if (entry) entry._ = value;
  else (resources.color ??= []).push({ $: { name }, _: value });
};

/**
 * Removes the branded splash: the launch window becomes a plain sheet in the app
 * background colour and the activity starts on `AppTheme`, so nothing is drawn
 * on top of the first screen.
 */
module.exports = function withInstantLaunch(config) {
  config = withAndroidManifest(config, configWithManifest => {
    const application = configWithManifest.modResults.manifest.application?.[0] ?? {};

    for (const activity of application.activity ?? []) {
      const name = String(activity.$?.['android:name'] ?? '');
      if (name.endsWith('MainActivity')) {
        activity.$['android:theme'] = '@style/AppTheme';
      }
    }

    return configWithManifest;
  });

  config = withAndroidStyles(config, configWithStyles => {
    const resources = configWithStyles.modResults.resources;
    const styles = (resources.style ??= []);

    // Drop the splash theme entirely; the activity no longer references it.
    resources.style = styles.filter(style => style.$?.name !== SPLASH_STYLE);

    const appTheme = resources.style.find(style => style.$?.name === 'AppTheme');
    if (appTheme) {
      const items = (appTheme.item ??= []);
      for (const attribute of ['android:windowBackground', 'android:windowSplashScreenBackground']) {
        const item = items.find(entry => entry.$?.name === attribute);
        if (item) item._ = APP_BACKGROUND;
        else items.push({ $: { name: attribute }, _: APP_BACKGROUND });
      }
      appTheme.item = items;
    }

    return configWithStyles;
  });

  config = withAndroidColors(config, configWithColors => {
    const resources = configWithColors.modResults.resources;
    setColor(resources, 'splashscreen_background', APP_BACKGROUND);
    setColor(resources, 'colorPrimary', BRAND);
    setColor(resources, 'iconBackground', ICON_BACKGROUND);
    return configWithColors;
  });

  return config;
};
