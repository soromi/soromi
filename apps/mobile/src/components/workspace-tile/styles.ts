//Config
import { defineStyles } from '@/config/theme'

export const makeStyles = defineStyles((theme) => ({
  tile: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  letters: { fontWeight: '600', textAlign: 'center' },
  running: {
    position: 'absolute',
    top: -2,
    right: -2,
    borderWidth: 2,
    borderRadius: theme.borderRadius.round,
    borderColor: theme.surface.page,
    backgroundColor: theme.surface.page,
  },
}))
