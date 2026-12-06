import { useEventListener } from 'expo';
import { useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, StyleSheet, View } from 'react-native';
import { colors } from '@/theme';

/**
 * Screen recording of the app, played inside the phone mockup on the welcome
 * screen. The file is a silent portrait phone capture with the device status
 * bar (clock, battery, Wi-Fi) cropped away at 424x812, so the frame has the
 * same shape as the recording and no black side bars.
 * Keep this ratio in step with `assets/videos/app-preview.mp4` (424x812).
 */
const previewVideo = require('../../assets/videos/app-preview.mp4');
const previewPoster = require('../../assets/videos/app-preview-poster.png');

/** Width / height of the recorded screen, shared with the welcome screen layout. */
export const APP_PREVIEW_ASPECT = 424 / 812;
const BEZEL = 6;
const BORDER = 1;
/** Height of the bezel band above the screen that holds the earpiece slit. */
const EARPIECE = 18;

/**
 * Largest rectangle with `aspect` (width / height) that fits inside `box`.
 * Floored, so a fractional layout pass can never push the video past the
 * frame's edge by a subpixel.
 */
function fitInside(box: { width: number; height: number }, aspect: number) {
  if (box.width <= 0 || box.height <= 0) return null;
  const widthFromHeight = box.height * aspect;
  return widthFromHeight <= box.width
    ? { width: Math.floor(widthFromHeight), height: Math.floor(box.height) }
    : { width: Math.floor(box.width), height: Math.floor(box.width / aspect) };
}

function PreviewSurface() {
  const [firstFramePainted, setFirstFramePainted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [focused, setFocused] = useState(true);
  // `currentState` can still be null on the very first frame, so treat anything
  // that is not an explicit background/inactive state as foreground.
  const [appActive, setAppActive] = useState(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );

  const shouldPlayRef = useRef(true);
  // Measured inner area of the phone screen, and the recording's real aspect
  // ratio, so the video can be scaled to fit instead of relying on the view to
  // crop it.
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [videoAspect, setVideoAspect] = useState(APP_PREVIEW_ASPECT);

  const player = useVideoPlayer(previewVideo, (instance) => {
    instance.loop = true;
    // The asset ships with no audio track at all; muting here as well keeps the
    // preview silent if the recording is ever replaced. Mixed so a song, podcast
    // or audiobook already playing on the phone keeps going without ducking.
    instance.muted = true;
    instance.volume = 0;
    instance.audioMixingMode = 'mixWithOthers';
    instance.staysActiveInBackground = false;
    // Start on mount, without waiting for a tap or for the view to attach.
    instance.play();
  });

  // Any paint or audible playback means the poster can be dropped; a load or
  // codec error keeps it in place so the frame never goes blank.
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    if (isPlaying) setFirstFramePainted(true);
  });
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'error') setFailed(true);
    if (status === 'readyToPlay') {
      // Prefer the loaded track's own dimensions over the bundled constant, so
      // a re-recorded asset at any ratio still fits the frame exactly.
      const size = player.videoTrack?.size;
      if (size && size.width > 0 && size.height > 0) setVideoAspect(size.width / size.height);
      // Some devices drop a play() issued before the source is loaded.
      if (shouldPlayRef.current) player.play();
    }
  });

  // Stop decoding as soon as the welcome screen is left (sign-in completes).
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setAppActive(state === 'active'),
    );
    return () => subscription.remove();
  }, []);

  const shouldPlay = focused && appActive && !failed;

  useEffect(() => {
    shouldPlayRef.current = shouldPlay;
  }, [shouldPlay]);

  useEffect(() => {
    // The preview is decorative: a playback failure must never take the welcome
    // screen down with it.
    try {
      if (shouldPlay) player.play();
      else player.pause();
    } catch {
      // Left on the poster.
    }
  }, [player, shouldPlay]);

  const fitted = fitInside(box, videoAspect);

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.stage]}
      onLayout={({ nativeEvent }) => {
        const { width, height } = nativeEvent.layout;
        setBox((current) =>
          current.width === width && current.height === height ? current : { width, height },
        );
      }}
    >
      {/* The video view is sized to the contained rect, not stretched over the
          screen, so even a platform that ignores `contentFit` cannot crop or
          overflow it. */}
      {fitted ? (
        <View
          style={[styles.clip, { width: fitted.width, height: fitted.height }]}
          pointerEvents="none"
        >
          <VideoView
            player={player}
            // The explicit width/height matter on web: `VideoView` maps to a raw
            // <video>, which is a replaced element, so absolute offsets alone
            // leave it at its intrinsic 480x854 CSS size and `object-fit` has
            // no smaller box to fit into. Filling the fitted box lets the
            // content scale down inside it.
            style={[StyleSheet.absoluteFill, styles.video]}
            // Contain, not cover: the recording keeps its whole frame, so the
            // app title and status-bar clocks are never cropped away.
            contentFit="contain"
            nativeControls={false}
            fullscreenOptions={{ enable: false }}
            allowsPictureInPicture={false}
            // Texture view honours the rounded corners of the frame on Android.
            surfaceType="textureView"
            onFirstFrameRender={() => setFirstFramePainted(true)}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          {/* Poster stays on top until the first frame is on screen, and
              replaces the video for good when playback fails. */}
          {failed || !firstFramePainted ? (
            <Image
              source={previewPoster}
              style={StyleSheet.absoluteFill}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Phone-frame app preview used on the welcome screen. It plays on its own as
 * soon as the screen appears and is decorative only: there is nothing to tap.
 */
export function AppPreview({ width }: { width: number }) {
  const screenWidth = width - (BEZEL + BORDER) * 2;
  const screenHeight = Math.round(screenWidth / APP_PREVIEW_ASPECT);

  return (
    <View
      style={[
        styles.body,
        {
          width,
          borderRadius: 32,
          paddingHorizontal: BEZEL,
          paddingBottom: BEZEL,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {/* The earpiece band is part of the bezel, above the screen, so the
          speaker slit sits at the top of the frame instead of on top of the
          recording. */}
      <View style={[styles.earpiece, { width: screenWidth, height: EARPIECE }]}>
        <View
          pointerEvents="none"
          style={[styles.speaker, { width: Math.max(28, Math.round(screenWidth * 0.28)) }]}
        />
      </View>

      <View style={[styles.screen, { width: screenWidth, height: screenHeight, borderRadius: 26 }]}>
        <PreviewSurface />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    backgroundColor: '#241C2E',
    borderWidth: BORDER,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    shadowColor: '#4A3728',
    shadowOpacity: 0.26,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  clip: {
    overflow: 'hidden',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  screen: {
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
  },
  earpiece: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  speaker: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#120C19',
  },
});
