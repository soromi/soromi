import { View } from 'react-native'

//Config
import { useThemedStyles } from '@/config/theme'

//Components
import { Text } from '../text'

//Styles
import { makeStyles } from './styles'

//Type
import type { Props } from './types'

/** A word or two on what something is or how it stands, beside its name. */
export const Badge = ({ tone = 'muted', ...props }: Props) => {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.root}>
      <Text variant="captionSemiBold" tone={tone} numberOfLines={1}>
        {props.label}
      </Text>
    </View>
  )
}
