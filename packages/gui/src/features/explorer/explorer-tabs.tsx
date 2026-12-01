import { useShallow } from 'zustand/react/shallow'

//Packages
import { pullsNeedingMe, repoKey, useClientStore } from '@soromi/client'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  cn,
} from '@soromi/ui'

//Store
import { FILES_ONLY, useAppStore } from '@/stores/app-store'

//Icons
import BrowserSvg from '@/assets/icons/browser.svg?react'
import FilesSvg from '@/assets/icons/files.svg?react'
import GitBranchSvg from '@/assets/icons/git-branch.svg?react'
import PlusSvg from '@/assets/icons/plus.svg?react'
import ReviewSvg from '@/assets/icons/review.svg?react'
import SkillsSvg from '@/assets/icons/skills.svg?react'
import TerminalSvg from '@/assets/icons/terminal.svg?react'

//Types
import type { SidebarMode } from '@/stores/app-store'

/** The Explorer's views, in the order they are offered. */
const TABS: { mode: SidebarMode; label: string; Icon: typeof FilesSvg }[] = [
  { mode: 'files', label: 'Files', Icon: FilesSvg },
  { mode: 'skills', label: 'Skills', Icon: SkillsSvg },
  { mode: 'git', label: 'Git changes', Icon: GitBranchSvg },
  { mode: 'review', label: 'Code review', Icon: ReviewSvg },
  { mode: 'terminal', label: 'Terminal', Icon: TerminalSvg },
  { mode: 'browser', label: 'Browser', Icon: BrowserSvg },
]

/**
 * The Explorer's open views as a row of icons, with a `+` that offers the rest. It is shown in two
 * places: at the top of the Explorer, where it switches between them and a hover ✕ closes one
 * (Files stays), and in a session's header while the Explorer is closed, where each icon opens it
 * on that view. `active` marks the one on screen; none is, while it is closed. The Browser's is
 * only there while the Browser tab is on (Settings, under Browser).
 */
export function ExplorerTabs({
  active,
  onSelect,
}: {
  active: SidebarMode | null
  onSelect: (mode: SidebarMode) => void
}) {
  const browserOn = useClientStore((s) => s.browser?.enabled ?? false)
  const { open, closeTab } = useAppStore(
    useShallow((s) => ({
      open: s.explorerTabs[s.active ?? ''] ?? FILES_ONLY,
      closeTab: s.closeExplorerTab,
    })),
  )
  // How many pull requests of the active workspace's repository want the person: the Code review
  // tab's dot, and the count beside its entry in `+`.
  const needsMe = useAppStore((s) => {
    if (!s.active) return 0
    const data = s.pulls[repoKey(s.active, s.gitFolder[s.active] ?? '')]
    return data ? pullsNeedingMe(data.pulls) : 0
  })
  const offered = browserOn ? TABS : TABS.filter((tab) => tab.mode !== 'browser')
  const shown = offered.filter((tab) => open.includes(tab.mode))
  const addable = offered.filter((tab) => !open.includes(tab.mode))

  return (
    <div className="flex flex-none items-center gap-0.5">
      {shown.map(({ mode, label, Icon }) => (
        <div key={mode} className="group/tab relative flex">
          <button
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active === mode}
            onClick={() => onSelect(mode)}
            className={cn(
              'flex h-[28px] w-[28px] cursor-pointer appearance-none items-center justify-center rounded-lg border-none bg-transparent text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text-dim)]',
              active === mode &&
                'bg-[var(--soromi-accent-dim)] text-[var(--soromi-accent)] hover:bg-[var(--soromi-accent-dim)] hover:text-[var(--soromi-accent)]',
            )}
          >
            <Icon width={15} height={15} />
          </button>
          {mode === 'review' && needsMe > 0 && (
            <span
              aria-hidden="true"
              title={`${needsMe} pull ${needsMe === 1 ? 'request wants' : 'requests want'} you`}
              className="pointer-events-none absolute top-[3px] right-[4px] h-[7px] w-[7px] rounded-full bg-[var(--soromi-amber)] shadow-[0_0_0_2px_var(--soromi-bg-terminal)]"
            />
          )}
          {/* Closable from the Explorer's own header only; the session header just opens views. */}
          {mode !== 'files' && active !== null && (
            <button
              type="button"
              title={`Close ${label}`}
              aria-label={`Close ${label}`}
              onClick={(event) => {
                event.stopPropagation()
                closeTab(mode)
              }}
              className="-top-1 -right-1 absolute flex h-3.5 w-3.5 cursor-pointer appearance-none items-center justify-center rounded-[4px] border-none bg-[var(--soromi-border-strong)] text-[var(--soromi-text)] opacity-0 transition-opacity hover:bg-[var(--soromi-danger)] hover:text-[var(--soromi-danger-on)] focus-visible:opacity-100 group-hover/tab:opacity-100"
            >
              <svg
                width="8"
                height="8"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          )}
        </div>
      ))}

      {addable.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title="Add a panel"
              aria-label="Add a panel"
              className="flex h-[28px] w-[28px] cursor-pointer appearance-none items-center justify-center rounded-lg border-none bg-transparent text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text-dim)] data-[state=open]:bg-[var(--soromi-bg-hover)] data-[state=open]:text-[var(--soromi-text-dim)]"
            >
              <PlusSvg width={14} height={14} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-[190px]">
            {addable.map(({ mode, label, Icon }) => (
              <DropdownMenuItem
                key={mode}
                onSelect={() => onSelect(mode)}
                className="flex items-center gap-2.5"
              >
                <Icon width={15} height={15} className="text-[var(--soromi-text-faint)]" />
                <span className="flex-1 text-[13px]">{label}</span>
                {mode === 'review' && needsMe > 0 && (
                  <span className="box-border inline-flex h-4 min-w-4 items-center justify-center rounded-[5px] bg-[color-mix(in_srgb,var(--soromi-accent)_16%,transparent)] px-1 font-bold text-[10px] text-[var(--soromi-accent)]">
                    {needsMe}
                  </span>
                )}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
