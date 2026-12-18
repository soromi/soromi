import { useCallback, useMemo } from 'react'
import { Pressable } from 'react-native'

//Config
import { useThemedStyles } from '@/config/theme'

//Components
import { Icon } from '../icon'
import { Text } from '../text'

//Styles
import { makeStyles } from './styles'

//Type
import type { LayoutChangeEvent } from 'react-native'
import type { SegmentProps } from './types'

/** One of a row's choices, as wide as its label asks for at least. */
export const Segment = (props: SegmentProps) => {
  const styles = useThemedStyles(makeStyles)
  const onSelect = props.onSelect
  const onPlace = props.onPlace
  const id = props.option.id
  const active = props.active

  const handlePress = useCallback(() => onSelect(id), [onSelect, id])
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => onPlace(id, event.nativeEvent.layout),
    [onPlace, id],
  )

  const state = useMemo(() => ({ selected: active }), [active])

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={state}
      style={[styles.segment, active && styles.active]}
      onPress={handlePress}
      onLayout={handleLayout}
    >
      {props.option.icon && (
        <Icon name={props.option.icon} size={14} tone={active ? 'action' : 'muted'} />
      )}
      <Text variant="bodySmSemiBold" tone={active ? 'heading' : 'muted'} numberOfLines={1}>
        {props.option.label}
      </Text>
    </Pressable>
  )
}
