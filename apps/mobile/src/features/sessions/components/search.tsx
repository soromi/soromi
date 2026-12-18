import { useCallback } from 'react'
import { View } from 'react-native'

//Components
import { Icon, IconButton, Input } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { SESSIONS } from '../constants/sessions'

//Type
import type { SearchProps } from '../types'

/** Over the workspaces: finds a session in any of them, by its name or its workspace's. */
export const SessionSearch = (props: SearchProps) => {
  const styles = useThemedStyles(makeStyles)
  const onChange = props.onChange

  const handleClear = useCallback(() => onChange(''), [onChange])

  return (
    <View style={styles.root}>
      <View style={styles.field}>
        <Icon name="search" size={15} />
        <Input
          bare
          value={props.query}
          placeholder={SESSIONS.search.placeholder}
          accessibilityLabel={SESSIONS.search.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={styles.input}
          onChangeText={onChange}
        />
        {props.query !== '' && (
          <IconButton icon="close" size="sm" label={SESSIONS.search.clear} onPress={handleClear} />
        )}
      </View>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.sm },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    minHeight: theme.control.md,
    paddingLeft: theme.spacing.sm2,
    paddingRight: theme.spacing.xs,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.surface.raised,
  },
  input: { flex: 1 },
}))
