import { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'

//Config
import { useThemedStyles } from '@/config/theme'

//Components
import { Segment } from './segment'

//Helpers
import { getOffset } from './helpers'

//Styles
import { makeStyles } from './styles'

//Type
import type { LayoutChangeEvent } from 'react-native'
import type { Place, Props } from './types'

/**
 * A row of choices of which one is picked: the views of a screen, say. They share its width while
 * their labels fit; where they do not (a narrow screen, large type) none is cut short: the row
 * scrolls sideways, to the one picked.
 */
export const Segmented = (props: Props) => {
  const styles = useThemedStyles(makeStyles)
  const scroll = useRef<ScrollView>(null)
  const [places, setPlaces] = useState<Record<string, Place>>({})
  const [row, setRow] = useState(0)
  const [content, setContent] = useState(0)
  const offset = getOffset(places[props.value], row, content)

  const handlePlace = useCallback(
    (id: string, { x, width }: Place) =>
      setPlaces((known) =>
        known[id]?.x === x && known[id]?.width === width ? known : { ...known, [id]: { x, width } },
      ),
    [],
  )
  const handleRow = useCallback(
    (event: LayoutChangeEvent) => setRow(event.nativeEvent.layout.width),
    [],
  )
  const handleContent = useCallback((width: number) => setContent(width), [])

  useEffect(() => scroll.current?.scrollTo({ x: offset, animated: true }), [offset])

  return (
    <View style={styles.root}>
      <ScrollView
        ref={scroll}
        horizontal
        accessibilityRole="tablist"
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bounces={false}
        overScrollMode="never"
        contentContainerStyle={styles.row}
        onLayout={handleRow}
        onContentSizeChange={handleContent}
      >
        {props.options.map((option) => (
          <Segment
            key={option.id}
            option={option}
            active={option.id === props.value}
            onSelect={props.onChange}
            onPlace={handlePlace}
          />
        ))}
      </ScrollView>
    </View>
  )
}
