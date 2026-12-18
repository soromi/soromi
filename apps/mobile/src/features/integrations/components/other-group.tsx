import { useCallback, useMemo, useState } from 'react'
import { Pressable, View } from 'react-native'

//Components
import { Icon, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { ItemRow } from './item-row'

//Constants
import { INTEGRATIONS } from '../constants/integrations'

//Helpers
import { animateFold } from '@/hooks/fold'

//Type
import type { OtherGroupProps } from '../types'

/** Integrations an agent has from one other place, folded away until asked for. */
export const OtherGroup = (props: OtherGroupProps) => {
  const styles = useThemedStyles(makeStyles)
  const [open, setOpen] = useState(false)
  const hint = INTEGRATIONS.hints[props.scope]

  const handleToggle = useCallback(() => {
    animateFold()
    setOpen((current) => !current)
  }, [])

  const state = useMemo(() => ({ expanded: open }), [open])

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={state}
        style={styles.head}
        onPress={handleToggle}
      >
        <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} />
        <Text variant="bodySm" tone="body">
          {props.label}
        </Text>
        <Text variant="caption" tone="muted">
          {props.items.length}
        </Text>
      </Pressable>
      {open && props.items.map((item) => <ItemRow key={item.id} item={item} />)}
      {open && hint && (
        <Text variant="caption" tone="muted" style={styles.hint}>
          {hint}
        </Text>
      )}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    minHeight: theme.control.md,
    paddingHorizontal: theme.spacing.md,
  },
  hint: { paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.sm2 },
}))
