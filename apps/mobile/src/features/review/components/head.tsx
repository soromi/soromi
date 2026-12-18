import { useCallback } from 'react'
import { View } from 'react-native'

//Components
import { Icon, IconButton, Input, RepoPicker, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { REVIEW } from '../constants/review'

//Type
import type { PullHeadProps } from '../types'

/** Over the pull requests: which repository they are of, asking again, and the search. */
export const PullHead = (props: PullHeadProps) => {
  const styles = useThemedStyles(makeStyles)
  const onQuery = props.onQuery
  const repos = props.repos

  const handleClear = useCallback(() => onQuery(''), [onQuery])

  return (
    <View style={styles.root}>
      <View style={styles.bar}>
        <Icon name="pull" size={15} />
        <View style={styles.repo}>
          {repos && repos.length > 1 ? (
            <RepoPicker folder={props.folder} repos={repos} onSelect={props.onSelect} />
          ) : (
            <Text variant="bodySmSemiBold" tone="body" numberOfLines={1}>
              {props.repo ?? props.workspace}
            </Text>
          )}
        </View>
        <IconButton icon="refresh" size="sm" label={REVIEW.refresh} onPress={props.onRefresh} />
      </View>
      <View style={styles.field}>
        <Icon name="search" size={15} />
        <Input
          bare
          value={props.query}
          placeholder={REVIEW.search}
          accessibilityLabel={REVIEW.search}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={styles.input}
          onChangeText={onQuery}
        />
        {props.query !== '' && (
          <IconButton icon="close" size="sm" label={REVIEW.clear} onPress={handleClear} />
        )}
      </View>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { paddingHorizontal: theme.spacing.md },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    minHeight: theme.control.md,
  },
  repo: { flex: 1 },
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
