//Config
import { defineStyles } from '@/config/theme'

export const makeStyles = defineStyles((theme) => ({
  tile: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  neutral: { backgroundColor: theme.surface.active },
  letters: { fontWeight: '700' },
}))
