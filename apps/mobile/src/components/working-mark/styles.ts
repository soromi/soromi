//Config
import { defineStyles } from '@/config/theme'

export const makeStyles = defineStyles((theme) => ({
  mark: { flexDirection: 'row', flexWrap: 'wrap', width: 12, height: 12, gap: 1.5 },
  pixel: { width: 3, height: 3, backgroundColor: theme.status.thinking },
}))
