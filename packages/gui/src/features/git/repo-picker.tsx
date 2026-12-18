//Packages
import { repoLabel } from '@soromi/client'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  cn,
} from '@soromi/ui'
import { Check } from 'lucide-react'

//Constants
import { FOLDER_MENU, FOLDER_ROW } from '@/shared/folder-menu'

/**
 * Which of a workspace's repositories a panel shows, when it has more than one: the root ("") and
 * the folders that are repositories of their own, as the daemon lists them with the git status.
 * Shared by the Git changes and Code review tabs, which follow the same choice.
 */
export function RepoPicker({
  folder,
  repos,
  onSelect,
}: {
  folder: string
  repos: string[]
  onSelect: (folder: string) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title="Choose a repository"
          className="flex h-[24px] min-w-0 max-w-full cursor-pointer appearance-none items-center gap-1.5 rounded-md border-none bg-[var(--soromi-bg-hover)] px-2 text-[12px] text-[var(--soromi-text-dim)] hover:text-[var(--soromi-text)]"
        >
          <span className="min-w-0 truncate">{repoLabel(folder)}</span>
          <svg
            width="10"
            height="10"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="flex-none text-[var(--soromi-text-faint)]"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={FOLDER_MENU}>
        {repos.map((repo) => (
          <DropdownMenuItem
            key={repo || 'root'}
            title={repo || undefined}
            onSelect={() => onSelect(repo)}
            className={cn(FOLDER_ROW, repo === folder && 'text-[var(--soromi-text)]')}
          >
            <span className="min-w-0 flex-1 truncate">{repoLabel(repo)}</span>
            {repo === folder && <Check className="text-[var(--soromi-accent)]" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
