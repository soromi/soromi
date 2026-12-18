import { repoLabel } from '@soromi/core'

//Constants
import { REPO_PICKER } from './constants'

//Type
import type { RepoChoice } from './types'

/** A repository by its folder's name, the root by that word. */
export const getRepoLabel = (folder: string): string => repoLabel(folder, REPO_PICKER.root)

/** A workspace's repositories as choices. */
export const toRepoChoices = (repos: string[]): RepoChoice[] =>
  repos.map((folder) => ({ folder, label: getRepoLabel(folder) }))
