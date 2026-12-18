//Config
import { defineStyles } from '@/config/theme'

export const makeStyles = defineStyles((theme) => ({
  root: {
    overflow: 'hidden',
    borderRadius: theme.borderRadius.lg,
    // A hairline round it, so it shows on a card of its own colour too.
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.border.default,
    backgroundColor: theme.surface.raised,
  },
  // The width of the whole at least, for the choices to share.
  row: { flexGrow: 1, gap: theme.spacing.xs, padding: theme.spacing.xs },
  segment: {
    flexGrow: 1,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
  },
  active: { backgroundColor: theme.surface.active },
}))
