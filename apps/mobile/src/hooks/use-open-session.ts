import { useRouter } from 'expo-router'
import { useCallback } from 'react'

//Config
import { routes } from '@/config/router'

//Hooks
import { useLayout } from './use-layout'

/**
 * Goes to a session's conversation. On a phone that is one more screen to come back from. Beside
 * the sessions column it takes the place of whatever was open: the column is how you move between
 * sessions there, so there is nothing to come back to. The two steps reach the navigator as one
 * change (the top screen is swapped), which is why screens do not animate in that layout: see
 * `screens/root`.
 */
export const useOpenSession = () => {
  const router = useRouter()
  const wide = useLayout().wide

  return useCallback(
    (id: string) => {
      if (wide && router.canDismiss()) router.dismissAll()
      router.push({ pathname: routes.app.session, params: { id } })
    },
    [router, wide],
  )
}
