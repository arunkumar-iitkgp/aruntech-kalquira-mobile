import { useCallback } from 'react';
import { useAudioPlayer } from 'expo-audio';

/**
 * Short, generated chimes for the tracing module: a soft pluck for each stroke,
 * a bright pop for each finished repetition and a four-note cheer for a
 * finished practice sheet.
 *
 * Sound is a bonus, never a requirement: a device with no audio, a denied
 * silent-mode session or a browser that blocks playback still gets the visual
 * feedback, and the tracing itself never waits on the player.
 */
const STROKE_SOUND = require('../../assets/sounds/stroke.wav');
const POP_SOUND = require('../../assets/sounds/pop.wav');
const CHEER_SOUND = require('../../assets/sounds/cheer.wav');

export function useTraceSounds() {
  const strokePlayer = useAudioPlayer(STROKE_SOUND);
  const popPlayer = useAudioPlayer(POP_SOUND);
  const cheerPlayer = useAudioPlayer(CHEER_SOUND);

  const stroke = useCallback(() => {
    try {
      void strokePlayer.seekTo(0);
      strokePlayer.play();
    } catch {
      // Keep tracing silently.
    }
  }, [strokePlayer]);

  const pop = useCallback(() => {
    try {
      void popPlayer.seekTo(0);
      popPlayer.play();
    } catch {
      // Keep tracing silently.
    }
  }, [popPlayer]);

  const cheer = useCallback(() => {
    try {
      void cheerPlayer.seekTo(0);
      cheerPlayer.play();
    } catch {
      // Keep tracing silently.
    }
  }, [cheerPlayer]);

  return { stroke, pop, cheer };
}
