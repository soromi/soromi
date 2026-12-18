import { useCallback, useMemo, useState } from 'react'
import { View } from 'react-native'

//Config
import { useThemedStyles } from '@/config/theme'

//Components
import { Chip } from '../chip'
import { Option } from '../option'
import { Sheet } from '../sheet'

//Constants
import { REPO_PICKER } from './constants'

//Helpers
import { getRepoLabel, toRepoChoices } from './helpers'

//Styles
import { makeStyles } from './styles'

//Type
import type { Props } from './types'

/**
 * Which of a workspace's repositories is shown, and the way to another: a workspace is often a
 * folder of several, each with changes and pull requests of its own.
 */
export const RepoPicker = (props: Props) => {
  const styles = useThemedStyles(makeStyles)
  const [open, setOpen] = useState(false)
  const onSelect = props.onSelect

  const choices = useMemo(() => toRepoChoices(props.repos), [props.repos])

  const handleOpen = useCallback(() => setOpen(true), [])

  const handleClose = useCallback(() => setOpen(false), [])

  const handleSelect = useCallback(
    (folder: string) => {
      setOpen(false)
      onSelect(folder)
    },
    [onSelect],
  )

  return (
    <View style={styles.root}>
      <Chip filled icon="folder" label={getRepoLabel(props.folder)} onPress={handleOpen} />
      <Sheet visible={open} title={REPO_PICKER.title} onClose={handleClose}>
        {choices.map((choice) => (
          <Option
            key={choice.folder}
            value={choice.folder}
            label={choice.label}
            hint={choice.folder}
            selected={choice.folder === props.folder}
            onSelect={handleSelect}
          />
        ))}
      </Sheet>
    </View>
  )
}
