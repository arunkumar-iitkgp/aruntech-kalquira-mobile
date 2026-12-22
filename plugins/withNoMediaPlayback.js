const { withAndroidManifest } = require('expo/config-plugins');

/**
 * The app only plays short sounds, speech and a muted preview while it is on
 * screen, so it must not declare a media-playback foreground service. Play
 * Console flags an unused FOREGROUND_SERVICE_MEDIA_PLAYBACK declaration with a
 * "foreground service" warning.
 *
 * `expo-audio` adds `AudioControlsService` (type `mediaPlayback`) and
 * `expo-video` can add `ExpoVideoPlaybackService` (type `mediaPlayback`). This
 * plugin runs after both and drops any service that declares that type, so the
 * merged manifest stays clean even if a library adds one again.
 */
module.exports = function withNoMediaPlayback(config) {
  return withAndroidManifest(config, configWithManifest => {
    const application = configWithManifest.modResults.manifest.application?.[0];
    if (!application || !Array.isArray(application.service)) {
      return configWithManifest;
    }

    application.service = application.service.filter(
      service => service.$?.['android:foregroundServiceType'] !== 'mediaPlayback'
    );

    if (application.service.length === 0) {
      delete application.service;
    }

    return configWithManifest;
  });
};
