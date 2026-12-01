import { ScrollView, View } from 'react-native'

//Components
import { IconButton, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { BrowserPane } from './pane'
import { BrowserStart } from './start'
import { BrowserTabChip } from './tab-chip'

//Constants
import { BROWSER } from '../constants/browser'

//Hooks
import { useBrowserTabs } from '../hooks/use-browser-tabs'

//State
import { useDaemonBrowserEnabled } from '@/states/daemon/daemon.state.hook'

//Type
import type { BrowserTabsProps } from '../types'

/**
 * A workspace's Browser tabs, the same ones as on the desktop: pages on the computer, one on screen
 * at a time, with a strip above to move between them, open another, or close the one shown.
 */
export const BrowserTabs = (props: BrowserTabsProps) => {
  const styles = useThemedStyles(makeStyles)
  const enabled = useDaemonBrowserEnabled()
  const browser = useBrowserTabs(props.workspace)
  const active = browser.active

  if (!enabled) {
    return (
      <View style={styles.off}>
        <Text variant="bodySm" tone="muted" style={styles.message}>
          {BROWSER.off}
        </Text>
      </View>
    )
  }

  return (
    <View style={styles.root}>
      <View style={styles.strip}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          style={styles.scroll}
          contentContainerStyle={styles.tabs}
        >
          {browser.tabs.map((tab) => (
            <BrowserTabChip
              key={tab.id}
              tab={tab}
              active={tab.id === active?.id}
              onSelect={browser.handleSelect}
              onClose={browser.handleClose}
            />
          ))}
        </ScrollView>
        <IconButton icon="plus" size="sm" label={BROWSER.open.new} onPress={browser.handleNew} />
      </View>
      {browser.starting || !active ? (
        <BrowserStart failure={browser.failure} onOpen={browser.handleOpen} />
      ) : (
        // One page at a time, its stream started over for each: going back to one has the daemon
        // send it as it stands.
        <BrowserPane key={active.id} tab={active} />
      )}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { flex: 1 },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
  },
  scroll: { flex: 1 },
  tabs: { gap: theme.spacing.xs, alignItems: 'center' },
  off: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.xl },
  message: { textAlign: 'center' },
}))
