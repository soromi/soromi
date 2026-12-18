import { Stack } from 'expo-router'
import { useMemo } from 'react'
import { View } from 'react-native'

//Config
import { defineStyles, useTheme, useThemedStyles } from '@/config/theme'

//Constants
import { NAVIGATION } from '@/features/layout/constants/navigation'

//Helpers
import { getHeaderTitle } from '@/features/layout/helpers'

//Hooks
import { useBanners } from '@/features/sessions/hooks/use-banners'
import { useLayout } from '@/hooks/use-layout'

//Screens
import { Sidebar } from '@/screens/shared/sidebar'

//State
import { useLinkPaired } from '@/states/link/link.state.hook'

/**
 * The app's one navigator: a stack, in the app's colours. On a wide screen (a tablet, a large
 * phone on its side) the sessions get a column of their own at its left, as on the desktop, and
 * the stack is what is open beside it.
 *
 * The stack keeps its place in the tree whichever way the screen is laid out, so turning the
 * device does not start the navigation over.
 */
export const RootNavigator = () => {
  const theme = useTheme()
  const styles = useThemedStyles(makeStyles)
  const layout = useLayout()
  const paired = useLinkPaired()
  const wide = layout.wide

  useBanners()

  const screenOptions = useMemo(
    () => ({
      headerStyle: { backgroundColor: theme.surface.page },
      headerTintColor: theme.text.heading,
      headerShadowVisible: false,
      contentStyle: { backgroundColor: theme.surface.page },
      // Beside the sessions column a screen takes the place of the one before it, as a pane does
      // on the desktop, and does not slide in over it. It is also what keeps the stack whole
      // there: picking another session swaps the top screen, and a second swap arriving while the
      // first was still sliding left Android with both on screen, one part-way across the other.
      animation: wide ? NAVIGATION.animation.wide : NAVIGATION.animation.narrow,
      // A screen under another is not drawn again while it is covered: a conversation behind its
      // panel would otherwise redraw for every piece of a reply nobody is looking at. It catches
      // up when it is back on top.
      freezeOnBlur: true,
    }),
    [theme, wide],
  )

  const settingsOptions = useMemo(() => getHeaderTitle(NAVIGATION.screens.settings.title), [])
  const aboutOptions = useMemo(() => getHeaderTitle(NAVIGATION.screens.about.title), [])
  const pairOptions = useMemo(() => getHeaderTitle(NAVIGATION.screens.pair.title), [])

  return (
    <View style={styles.root}>
      {wide && paired && <Sidebar />}
      <View style={styles.main}>
        <Stack screenOptions={screenOptions}>
          <Stack.Screen name="index" options={NAVIGATION.screens.sessions} />
          <Stack.Screen name="settings" options={settingsOptions} />
          <Stack.Screen name="about" options={aboutOptions} />
          <Stack.Screen name="pair" options={pairOptions} />
          <Stack.Screen name="session/[id]/index" options={NAVIGATION.screens.session} />
          <Stack.Screen name="session/[id]/panel" options={NAVIGATION.screens.panel} />
          <Stack.Screen name="session/[id]/agent" options={NAVIGATION.screens.agent} />
          <Stack.Screen name="workspace/new" options={NAVIGATION.screens.newWorkspace} />
          <Stack.Screen name="workspace/[name]/sessions" options={NAVIGATION.screens.workspace} />
          <Stack.Screen
            name="workspace/[name]/settings"
            options={NAVIGATION.screens.workspaceSettings}
          />
          <Stack.Screen
            name="workspace/[name]/conversations"
            options={NAVIGATION.screens.conversations}
          />
          <Stack.Screen name="workspace/[name]/usage" options={NAVIGATION.screens.usage} />
          <Stack.Screen name="workspace/[name]/file" options={NAVIGATION.screens.file} />
          <Stack.Screen name="workspace/[name]/diff" options={NAVIGATION.screens.diff} />
          <Stack.Screen name="workspace/[name]/reviews" options={NAVIGATION.screens.reviews} />
          <Stack.Screen name="workspace/[name]/pull" options={NAVIGATION.screens.pull} />
          <Stack.Screen name="accounts" options={NAVIGATION.screens.accounts} />
          <Stack.Screen name="account/[name]" options={NAVIGATION.screens.account} />
          <Stack.Screen name="integrations" options={NAVIGATION.screens.integrations} />
          <Stack.Screen name="integration/[key]" options={NAVIGATION.screens.integration} />
        </Stack>
      </View>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { flex: 1, flexDirection: 'row', backgroundColor: theme.surface.page },
  main: { flex: 1 },
}))
