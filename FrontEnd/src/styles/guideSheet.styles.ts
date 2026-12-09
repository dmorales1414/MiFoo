import { StyleSheet } from 'react-native';

import { colors, radii, spacing, themedStyles } from './theme';

// Shared by every "i" guide sheet (Home, Pantry, Meals).
export const guideStyles = themedStyles(() => StyleSheet.create({
  // The grey "i" button. `round` is the small circle used on Home next to the bell.
  button: {
    width: 52,
    height: 52,
    borderRadius: radii.lg,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonRound: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'transparent' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: spacing.xl,
    maxHeight: '85%',
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  title: { fontSize: 20, fontWeight: '800', color: colors.textPrimary },
  row: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBlue: { backgroundColor: colors.primarySoft },
  rowTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: 2 },
  rowBody: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
}));
