import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { NeutralAgeScreen } from '@/components/NeutralAgeScreen';
import { readAgeGate, recordAgeBand, type AgeBand } from '@/lib/ageGate';
import { colors } from '@/theme';

/**
 * The app-wide neutral age gate.
 *
 * Google Play Families Policy needs the neutral age screen to come first: it
 * must be answered before any mixed-audience SDK or network flow runs. This
 * provider is therefore the outermost component inside `SafeAreaProvider`, and
 * it renders the whole app tree only after an age group exists.
 *
 *   • No record yet, or a record without a valid group, means the screen is
 *     shown and nothing else is mounted. Nothing is collected or sent.
 *   • `child` and `teen` put the device in child-safe mode: no account, no
 *     billing, no push, no error reporting, no outside links.
 *   • `adult` opens the parent-owned tree (sign-in, purchases, parent PIN).
 *
 * An unknown answer is treated as a child by `childSafe`, never as an adult.
 */
type AgeModeValue = {
  band: AgeBand;
  /** Child, teen or unknown age: only child-safe flows may run. */
  childSafe: boolean;
  /** Records a new age group and applies it at once. */
  setBand: (band: AgeBand) => Promise<void>;
};

const AgeModeContext = createContext<AgeModeValue | null>(null);

export function AgeGateProvider({ children }: { children: ReactNode }) {
  // `undefined` = still reading; `null` = no answer for this notice version.
  const [band, setBandState] = useState<AgeBand | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    readAgeGate()
      .then((record) => {
        if (!alive) return;
        // A record from an older build has no group: ask again instead of
        // guessing, so the screen is never skipped on an unknown answer.
        setBandState(record?.ageBand ?? null);
      })
      .catch(() => {
        if (alive) setBandState(null);
      });
    return () => {
      alive = false;
    };
  }, []);

  const setBand = async (next: AgeBand) => {
    await recordAgeBand(next);
    setBandState(next);
  };

  if (band === undefined) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.ink} />
      </View>
    );
  }

  if (band === null) {
    return <NeutralAgeScreen onResult={(next) => void setBand(next)} />;
  }

  return (
    <AgeModeContext.Provider value={{ band, childSafe: band !== 'adult', setBand }}>
      {children}
    </AgeModeContext.Provider>
  );
}

export function useAgeMode(): AgeModeValue {
  const value = useContext(AgeModeContext);
  if (!value) throw new Error('useAgeMode must be used inside AgeGateProvider');
  return value;
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
});
