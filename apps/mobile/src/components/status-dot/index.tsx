import { View } from 'react-native'

//Config
import { useThemedStyles } from '@/config/theme'

//Hooks
import { useReducedMotion } from '@/hooks/use-reduced-motion'

//Components
import { Pulse } from './pulse'

//Constants
import { STATUS_DOT } from './constants'

//Styles
import { makeStyles } from './styles'

//Type
import type { Props } from './types'

/**
 * A session's status as a dot: working, waiting on the user, blocked, finished, or idle. One at
 * work or waiting pulses, as the desktop's does.
 */
export const StatusDot = (props: Props) => {
  const styles = useThemedStyles(makeStyles)
  const still = useReducedMotion()

  return (
    <View style={styles.root}>
      {!still && STATUS_DOT.pulsing.includes(props.status) && <Pulse status={props.status} />}
      <View style={[styles.dot, styles[props.status]]} />
    </View>
  )
}
