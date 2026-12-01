import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import { useTransport } from '@soromi/client'
import {
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Utils
import { openExternal, quit } from '@/lib/host'

//Constants
import { APP_VERSION, REPO_URL } from '@/config'

//Components
import { AboutHero } from '@/shared/about-hero'
import { SoromiMark } from '@/shared/soromi-mark'

//Icons
import CaretSvg from '@/assets/icons/caret.svg?react'

/** The app menu, behind "Soromi" in the title band: about, docs, settings, updates, quit.
 * Settings and keep-awake also live in the status bar. */
export function AppMenu() {
  const transport = useTransport()
  const { openSettings, setNotice } = useAppStore(
    useShallow((s) => ({ openSettings: s.openSettings, setNotice: s.setNotice })),
  )
  const [aboutOpen, setAboutOpen] = useState(false)

  const checkUpdates = () => {
    setNotice('Checking for updates…')
    transport.send({ type: 'check-update' })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            title="Soromi"
            className="flex cursor-pointer appearance-none items-center gap-[7px] rounded-[8px] border-none bg-transparent py-[4px] pr-2 pl-[6px] outline-none hover:bg-[var(--soromi-bg-hover)] focus-visible:outline-none data-[state=open]:bg-[var(--soromi-bg-hover)]"
          >
            <SoromiMark width={15} height={14} />
            <span className="font-medium text-[14px] text-[var(--soromi-text)]">Soromi</span>
            <CaretSvg width={14} height={14} className="text-[var(--soromi-text-faint)]" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[230px]">
          <div className="flex items-center gap-2.5 px-3 pt-2 pb-1.5">
            <span className="flex h-[30px] w-[22px] items-center justify-center">
              <SoromiMark width={16} height={15} />
            </span>
            <div>
              <div className="font-semibold text-[13px] text-[var(--soromi-text)]">Soromi</div>
              <div className="text-[11px] text-[var(--soromi-text-faint)]">
                Version {APP_VERSION}
              </div>
            </div>
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setAboutOpen(true)}>About Soromi</DropdownMenuItem>
          <DropdownMenuItem onClick={() => openExternal(REPO_URL)}>
            Help &amp; docs
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={openSettings}>
            Settings
            <span className="ml-auto text-[var(--soromi-text-faint)] text-xs">⌘,</span>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={checkUpdates}>Check for updates…</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={quit}>
            Quit Soromi
            <span className="ml-auto text-[var(--soromi-text-faint)] text-xs">⌘Q</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={aboutOpen} onOpenChange={setAboutOpen}>
        <DialogContent
          hideClose
          className="max-w-[380px] gap-0 overflow-hidden rounded-[16px] border-[var(--soromi-border)] bg-[var(--soromi-bg-sidebar)] p-0 [box-shadow:var(--soromi-shadow-float)]"
        >
          <AboutHero fade="var(--soromi-bg-sidebar)" />
          <div className="flex flex-col items-center gap-3 px-7 pb-6 text-center">
            <p className="m-0 text-[13px] text-[var(--soromi-text-dim)] leading-[1.5]">
              A small, fast home for AI coding agents. The daemon on this computer runs them; this
              window, and your phone, are views of it.
            </p>
            <button
              type="button"
              className="cursor-pointer appearance-none border-0 bg-transparent font-medium text-[12.5px] text-[var(--soromi-accent)] hover:underline"
              onClick={() => openExternal(REPO_URL)}
            >
              github.com/soromi/soromi
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
