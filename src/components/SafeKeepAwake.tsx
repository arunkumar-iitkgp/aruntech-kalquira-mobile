import { useKeepAwake } from 'expo-keep-awake';
import { Component, type ReactNode } from 'react';
import { reportError } from '@/lib/monitoring';

/** Stable tag so repeated mounts of the same game share one screen lock. */
export const GAMEPLAY_KEEP_AWAKE_TAG = 'kalquira-gameplay';

type BoundaryState = { failed: boolean };

/**
 * A sleep-lock failure (unsupported OS, revoked permission, a broken native
 * module) must never take the game down with it. This boundary drops only the
 * invisible lock component; the screen around it keeps rendering normally.
 */
class KeepAwakeBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  override state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    reportError(error, { severity: 'warning', source: 'keep-awake' });
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

function KeepAwakeLock({ tag }: { tag: string }) {
  // `suppressDeactivateWarnings` also swallows a failed release on unmount, so
  // leaving a game can never surface an unhandled promise from the OS.
  useKeepAwake(tag, { suppressDeactivateWarnings: true });
  return null;
}

/**
 * Keeps the screen on while a child is actively playing, and releases the lock
 * the moment the screen unmounts. Mount it only on active gameplay surfaces —
 * never on the tab shell or idle screens — so the app does not hold the display
 * awake in the background.
 */
export function SafeKeepAwake({ tag = GAMEPLAY_KEEP_AWAKE_TAG }: { tag?: string }) {
  return (
    <KeepAwakeBoundary>
      <KeepAwakeLock tag={tag} />
    </KeepAwakeBoundary>
  );
}
