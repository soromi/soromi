import { pullsNeedingMe } from '@soromi/core'
import { useMemo } from 'react'
import { View } from 'react-native'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { PanelTab } from './tab'

//Constants
import { PANEL } from '../constants/panel'

//Hooks
import { usePulls } from '@/hooks/use-pulls'

//State
import { useDaemonBrowserEnabled } from '@/states/daemon/daemon.state.hook'

//Type
import type { TabsProps } from '../types'

/**
 * The panel's views as a row of icons, as the desktop has them. It is shown in two places: in a
 * session's header, where each icon opens the panel on that view, and at the top of the panel
 * itself, where it moves between them. The Browser's is only there while the computer has the
 * Browser tab on.
 */
export const PanelTabs = (props: TabsProps) => {
  const styles = useThemedStyles(makeStyles)
  const browserOn = useDaemonBrowserEnabled()
  const pulls = usePulls(props.workspace ?? '').list
  const wanted = useMemo(() => pullsNeedingMe(pulls?.pulls ?? []) > 0, [pulls])
  const views = useMemo(
    () => (browserOn ? PANEL.views : PANEL.views.filter((view) => view.id !== 'browser')),
    [browserOn],
  )

  return (
    <View accessibilityRole="tablist" style={styles.root}>
      {views.map((option) => (
        <PanelTab
          key={option.id}
          option={option}
          active={option.id === props.active}
          marked={option.id === 'review' && wanted}
          onSelect={props.onSelect}
        />
      ))}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs },
}))
