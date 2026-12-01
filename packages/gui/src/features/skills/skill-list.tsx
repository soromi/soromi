import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import { useClientStore, useTransport } from '@soromi/client'
import { ConfirmDialog, SkillList as SkillListView } from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Types
import type { Skill } from '@soromi/protocol'

/** Where a skill lives, and so who loses it: the project's sessions, or every project the account
 * works in. */
const reach = (skill: Skill): string =>
  skill.scope === 'project'
    ? 'It is part of this project, so every session here loses it.'
    : 'It is one of your own, kept with the account, so every project it works in loses it.'

/**
 * The active session's slash commands and skills. Wires the store + transport to the shared
 * presentational list; clicking a card types `/name ` into the terminal (it does not run), so you
 * can add arguments and press Enter yourself. A card's trash button moves the command's file or the
 * skill's folder to the computer's Trash, after asking.
 */
export function SkillList() {
  const transport = useTransport()
  const { active, activeSession } = useAppStore(
    useShallow((s) => ({ active: s.active, activeSession: s.activeSession })),
  )
  const skills = useClientStore((s) => s.skills)
  const [trashing, setTrashing] = useState<Skill | null>(null)
  const session = active ? activeSession[active] : undefined
  const list = session ? skills[session] : undefined

  // Refresh when the active session changes.
  useEffect(() => {
    if (session) transport.send({ type: 'list-skills', session })
  }, [session, transport])

  if (!session) return null

  const insert = (name: string) => {
    transport.send({ type: 'input', session, data: `/${name} ` })
  }

  return (
    <>
      <SkillListView skills={list} onInsert={insert} onTrash={setTrashing} />
      <ConfirmDialog
        open={trashing !== null}
        onOpenChange={(open) => !open && setTrashing(null)}
        title={trashing?.kind === 'command' ? 'Move command to Trash' : 'Move skill to Trash'}
        destructive
        confirmLabel="Move to Trash"
        onConfirm={() => {
          if (trashing)
            transport.send({
              type: 'trash-skill',
              session,
              name: trashing.name,
              kind: trashing.kind,
              scope: trashing.scope,
            })
          setTrashing(null)
        }}
      >
        Move /{trashing?.name} to the computer's Trash? {trashing && reach(trashing)} You can
        restore it from the Trash.
      </ConfirmDialog>
    </>
  )
}
