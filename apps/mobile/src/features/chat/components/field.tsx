import { WORKING_FIELD } from '@soromi/core'
import { View } from 'react-native'

//Components
import { DotField } from '@/components'

//Config
import { defineStyles, useTheme, useThemedStyles } from '@/config/theme'

//Constants
import { CHAT } from '../constants/chat'

//State
import { useDaemonWorkspaceColor } from '@/states/daemon/daemon.state.hook'

//Type
import type { ChatFieldProps, WorkingFieldProps } from '../types'

/** Behind a chat nothing has been said in: a field of dots in its workspace's colour. */
export const NewChatField = (props: ChatFieldProps) => (
  <DotField color={useDaemonWorkspaceColor(props.workspace)} active={props.active} />
)

/** While the agent works, amber dots rise behind the message box and breathe with it. */
export const WorkingField = (props: WorkingFieldProps) => {
  const theme = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View pointerEvents="none" style={styles.root}>
      <DotField color={theme.status.thinking} preset={WORKING_FIELD} active={props.active} />
    </View>
  )
}

const makeStyles = defineStyles(() => ({
  // A little over the box, so the dots are seen rising past its top edge.
  root: { position: 'absolute', top: -CHAT.working.rise, right: 0, bottom: 0, left: 0 },
}))
