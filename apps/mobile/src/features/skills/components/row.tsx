import { useRouter } from 'expo-router'
import { useCallback, useMemo } from 'react'
import { Alert, Pressable } from 'react-native'

//Components
import { Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { SKILLS } from '../constants/skills'

//Helpers
import { getSkillCommand, getSkillOrigin, getTrashMessage } from '../helpers'

//Services
import { LinkService } from '@/services/link'

//State
import { useChatActions } from '@/states/chat/chat.state.hook'

//Type
import type { PressableStateCallbackType } from 'react-native'
import type { RowProps } from '../types'

/**
 * One command or skill. Picking it writes `/name ` into the session's message box and goes back
 * there; it is not run, so arguments can be added before sending. A long press moves it to the
 * computer's Trash, after asking: a command's file, a skill's folder.
 */
export const SkillRow = (props: RowProps) => {
  const styles = useThemedStyles(makeStyles)
  const router = useRouter()
  const actions = useChatActions()
  const session = props.session
  const skill = props.skill
  const usable = props.usable

  const handlePick = useCallback(() => {
    actions.setDraft(session, `${getSkillCommand(skill)} `)
    router.back()
  }, [actions, router, session, skill])

  const handleTrash = useCallback(() => {
    Alert.alert(SKILLS.trash.title[skill.kind], getTrashMessage(skill), [
      { text: SKILLS.trash.cancel, style: 'cancel' },
      {
        text: SKILLS.trash.confirm,
        style: 'destructive',
        onPress: () =>
          LinkService.send({
            type: 'trash-skill',
            session,
            name: skill.name,
            kind: skill.kind,
            scope: skill.scope,
          }),
      },
    ])
  }, [session, skill])

  // Not `disabled`: a long press still offers the Trash where picking it can't write a message.
  const state = useMemo(() => ({ disabled: !usable }), [usable])

  const getStyle = useCallback(
    (state: PressableStateCallbackType) => [styles.row, state.pressed && styles.pressed],
    [styles],
  )

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={state}
      accessibilityHint={SKILLS.trash.hint}
      style={getStyle}
      onPress={usable ? handlePick : undefined}
      onLongPress={handleTrash}
    >
      <Text variant="mono">{getSkillCommand(skill)}</Text>
      {skill.description && (
        <Text variant="bodySm" tone="body" numberOfLines={3}>
          {skill.description}
        </Text>
      )}
      <Text variant="caption" tone="muted">
        {getSkillOrigin(skill)}
      </Text>
    </Pressable>
  )
}

const makeStyles = defineStyles((theme) => ({
  row: {
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm2,
  },
  pressed: { backgroundColor: theme.surface.raised },
}))
