import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { PageWrap, Screen, TopBar } from '@/components/ui';
import type { LegalDocument } from '@/content/legalDocument';
import { colors } from '@/theme';

/**
 * One renderer for the Privacy Policy and Terms screens.
 *
 * The content is structured data (`src/content/`), not Markdown, so the app
 * needs no renderer dependency and the text stays selectable and accessible.
 * The matching Markdown file at the repository root is the copy to publish at
 * a public URL for Google Play.
 */
export function LegalDocumentScreen({ document }: { document: LegalDocument }) {
  return (
    <Screen>
      <TopBar title={document.title} subtitle={document.subtitle} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={styles.metaRow}>
            <Text style={styles.meta}>Effective {document.effectiveDate}</Text>
            <Text style={styles.meta}>{document.versionLabel}</Text>
          </View>

          {document.intro.map((paragraph) => (
            <Text key={paragraph} style={styles.intro}>
              {paragraph}
            </Text>
          ))}

          {document.sections.map((section) => (
            <View key={section.heading} style={styles.section}>
              <Text style={styles.heading}>{section.heading}</Text>
              {section.intro ? <Text style={styles.body}>{section.intro}</Text> : null}
              {section.bullets?.map((bullet) => (
                <View key={bullet} style={styles.bulletRow}>
                  <Text style={styles.bulletMark}>•</Text>
                  <Text style={styles.bulletText}>{bullet}</Text>
                </View>
              ))}
              {section.note ? <Text style={styles.note}>{section.note}</Text> : null}
            </View>
          ))}

          <Text style={styles.footer}>
            This screen is part of the app. The same notice is published as a web page for Google
            Play and can be printed or saved by your browser.
          </Text>
        </PageWrap>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingTop: 4,
    paddingBottom: 36,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 6,
    backgroundColor: colors.primarySoft,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  meta: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
  },
  intro: {
    marginTop: 14,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '600',
    color: colors.ink,
  },
  section: {
    marginTop: 22,
  },
  heading: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: '900',
    color: colors.ink,
  },
  body: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
  },
  bulletRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 7,
  },
  bulletMark: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '900',
    color: colors.primary,
  },
  bulletText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
  },
  note: {
    marginTop: 10,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.ink,
    backgroundColor: colors.goldSoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  footer: {
    marginTop: 28,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.muted,
    textAlign: 'center',
  },
});
