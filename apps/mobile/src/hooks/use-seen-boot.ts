import { useEffect } from 'react'

//Constants
import { STORAGE } from '@/services/storage.constants'

//Services
import { StorageService } from '@/services/storage'

//State
import { DaemonStore } from '@/states/daemon/daemon.state'
import { SeenStore } from '@/states/seen/seen.state'
import { toSeen } from '@/states/seen/seen.state.helpers'

/**
 * Brings back when each session was last seen, keeps it as it changes, and takes note of the
 * sessions the computer lists, so the next thing one does is news and what it did before is not.
 */
export const useSeenBoot = () => {
  useEffect(() => {
    let left = false
    let stop = () => {}
    let timer: ReturnType<typeof setTimeout> | undefined

    const start = async () => {
      const kept = toSeen(await StorageService.loadSeen())
      if (left) return
      const seen = SeenStore.getState().actions
      seen.load(kept)
      // Only now: a list that came before what was kept would have made every session look seen.
      const meet = () =>
        seen.meet(DaemonStore.getState().workspaces.flatMap((workspace) => workspace.sessions))
      meet()
      const stopMeeting = DaemonStore.subscribe((state, before) => {
        if (state.workspaces !== before.workspaces) meet()
      })
      const stopSaving = SeenStore.subscribe((state, before) => {
        if (state.sessions === before.sessions) return
        clearTimeout(timer)
        timer = setTimeout(
          () => StorageService.saveSeen(JSON.stringify(SeenStore.getState().sessions.at)),
          STORAGE.saveMs,
        )
      })
      stop = () => {
        stopMeeting()
        stopSaving()
      }
    }
    void start()

    return () => {
      left = true
      clearTimeout(timer)
      stop()
    }
  }, [])
}
