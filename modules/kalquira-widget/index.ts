import { requireOptionalNativeModule } from 'expo';

/**
 * Android home screen widget bridge.
 *
 * The module exists only in Android builds (`expo-module.config.json` declares
 * the Android platform alone), so this file resolves to `null` on iOS and web
 * and every caller can treat the widget as optional.
 */
export type KalquiraWidgetNativeModule = {
  /** Stores the formatted payload and refreshes every placed widget. */
  setState: (payload: string) => Promise<boolean>;
  /** Re-renders placed widgets without changing the stored payload. */
  refresh: () => Promise<boolean>;
};

const KalquiraWidget =
  requireOptionalNativeModule<KalquiraWidgetNativeModule>('KalquiraWidget');

export default KalquiraWidget;
