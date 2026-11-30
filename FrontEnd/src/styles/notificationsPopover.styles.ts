import { StyleSheet } from 'react-native';
import { colors, radii, shadows, spacing, themedStyles } from './theme';

export const styles = themedStyles(() => StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.12)' },
  popoverRow: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  popover: {
    width: '90%',
    maxWidth: 380,
    maxHeight: 460,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: spacing.sm,
    ...shadows.floating,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: '800', color: colors.textPrimary },
  roundButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { flexGrow: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  rowSub: { fontSize: 13 },
  empty: { alignItems: 'center', gap: 4, paddingVertical: spacing.xl },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  emptyText: { fontSize: 13, color: colors.textSecondary },
  footerLink: { alignItems: 'center', paddingVertical: spacing.sm },
  footerText: { fontSize: 14, fontWeight: '600', color: colors.primaryText },
}));
