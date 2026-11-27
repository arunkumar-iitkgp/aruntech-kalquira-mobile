const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Release builds ship with R8/ProGuard enabled (`android.enableMinifyInReleaseBuilds`),
 * and the Razorpay SDK reflects over its callbacks and payment model classes.
 * Without the keep rules below, a release build can open checkout and then drop
 * the payment callback, so the parent is charged but the app never hears about
 * it. Prebuild regenerates `android/`, so the rules are appended here instead
 * of being edited into the generated `proguard-rules.pro` by hand.
 */
const RAZORPAY_RULES = `
# Razorpay Checkout SDK (react-native-razorpay)
-keepattributes *Annotation*
-dontwarn com.razorpay.**
-keep class com.razorpay.** { *; }
-optimizations !method/inlining/
-keepclasseswithmembers class * {
  public void onPayment*(...);
}
`;

module.exports = (config) =>
  withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const file = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'proguard-rules.pro',
      );
      const existing = await fs.promises.readFile(file, 'utf8').catch(() => '');
      if (existing.includes('com.razorpay')) return modConfig;
      await fs.promises.writeFile(
        file,
        `${existing.trimEnd()}\n${RAZORPAY_RULES}`,
        'utf8',
      );
      return modConfig;
    },
  ]);
