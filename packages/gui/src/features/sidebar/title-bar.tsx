//Packages
import { cn } from '@soromi/ui'

//Utils
import { isMac } from '@/lib/platform'

//Components
import { AppMenu } from './app-menu'

/**
 * The band across the top of the sidebar: the app menu, beside the window's own buttons on macOS.
 * It drags the window; its rule lines up with the content panel's header.
 */
export function TitleBar() {
  return (
    // On macOS the left inset clears the overlaid traffic lights (hiddenInset title bar; see the
    // Electron shell's window.ts).
    <div
      data-drag-region
      className={cn(
        'box-border flex h-[41px] flex-none select-none items-center gap-[9px] border-[var(--soromi-border-subtle)] border-b pr-3',
        isMac ? 'pl-[76px]' : 'pl-3',
      )}
    >
      <AppMenu />
    </div>
  )
}
