import { selectedEffort, selectedModel } from '@soromi/core'
import { useCallback, useState } from 'react'

//Components
import { Option } from '@/components'

//Components
import { EffortSlider } from './effort'

//Constants
import { CHAT } from '../constants/chat'

//Helpers
import { animateFold } from '@/hooks/fold'
import { findModel, splitModels, toModelKey } from '../helpers'

//Services
import { LinkService } from '@/services/link'

//Type
import type { RunModelsProps } from '../types'

/**
 * The models a chat can run, the first few with the rest folded under them, and the effort of a
 * model that takes one. Both apply at once, with the sheet left open.
 */
export const RunModels = (props: RunModelsProps) => {
  const [older, setOlder] = useState(false)
  const models = props.models
  const session = props.session
  const effort = props.effort
  const current = selectedModel(models, props.model)
  const level = selectedEffort(models, effort)
  const split = splitModels(models.models, CHAT.run.featured)
  // The one in use is never hidden.
  const shown = older || split.older.some((option) => option.value === current.value)

  const handleModel = useCallback(
    (key: string) => {
      const option = findModel(models, key)
      if (!option) return
      // The effort is kept for a model that takes one, and dropped for one that does not.
      LinkService.send({
        type: 'chat-set-model',
        session,
        model: option.value,
        effort: option.effort ? effort : null,
      })
    },
    [models, session, effort],
  )

  const handleEffort = useCallback(
    (next: string) =>
      LinkService.send({ type: 'chat-set-model', session, model: current.value, effort: next }),
    [session, current.value],
  )

  const handleOlder = useCallback(() => {
    animateFold()
    setOlder((value) => !value)
  }, [])

  return (
    <>
      {[...split.featured, ...(shown ? split.older : [])].map((option) => (
        <Option
          key={toModelKey(option.value)}
          value={toModelKey(option.value)}
          label={option.label}
          hint={option.description}
          selected={option.value === current.value}
          onSelect={handleModel}
        />
      ))}
      {split.older.length > 0 && (
        <Option
          value="older"
          label={shown ? CHAT.run.fewer : CHAT.run.older(split.older.length)}
          tone="muted"
          chevron={shown ? 'up' : 'down'}
          onSelect={handleOlder}
        />
      )}
      {current.effort && models.effortLevels.length > 0 && level && (
        <EffortSlider models={models} level={level} onPick={handleEffort} />
      )}
    </>
  )
}
