import { View } from 'react-native'

//Components
import { Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { LoginUsageRow } from './login'

//Helpers
import { getLoginKey } from '../helpers'

//Type
import type { AccountCardProps } from '../types'

/** One account's usage: its name, and each of its logins under it. */
export const AccountUsageCard = (props: AccountCardProps) => {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={[styles.root, props.bare ? styles.flush : styles.card]}>
      <Text variant="bodySemiBold">{props.group.account}</Text>
      {props.group.logins.map((login) => (
        <LoginUsageRow key={getLoginKey(login)} login={login} now={props.now} />
      ))}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { gap: theme.spacing.md, padding: theme.spacing.md },
  card: { borderRadius: theme.borderRadius.lg, backgroundColor: theme.surface.raised },
  // On a sheet the rows above and below already sit at its edge.
  flush: { paddingVertical: theme.spacing.sm },
}))
