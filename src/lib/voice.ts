import * as Speech from 'expo-speech';
import { useCallback, useEffect } from 'react';

/**
 * Friendly spoken cues for the tracing module: "A for Apple", "Great job!".
 *
 * The system voice reads these out on Android, iOS and the web. Everything here
 * is best effort — a device with no voice installed, a muted phone or a browser
 * that blocks speech simply stays quiet, and the lesson never waits for it.
 */
const VOICE_OPTIONS = {
  rate: 0.92,
  pitch: 1.1,
} as const;

export function useVoice() {
  const stop = useCallback(() => {
    Speech.stop().catch(() => {
      // Nothing to stop.
    });
  }, []);

  const say = useCallback((text: string) => {
    try {
      Speech.stop().catch(() => {
        // Starting the new sentence matters more than stopping the old one.
      });
      Speech.speak(text, {
        ...VOICE_OPTIONS,
        onError: () => {
          // Silent devices still get every visual reward.
        },
      });
    } catch {
      // Keep going without a voice.
    }
  }, []);

  // Leaving the screen should not leave a sentence hanging in the air.
  useEffect(() => stop, [stop]);

  return { say, stop };
}
