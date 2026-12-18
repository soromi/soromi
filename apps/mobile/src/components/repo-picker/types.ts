/** One of a workspace's repositories, to pick: its folder, and what it is called. */
export type RepoChoice = {
  folder: string
  label: string
}

export type Props = {
  /** The folder whose repository is shown; `''` is the workspace's root. */
  folder: string
  repos: string[]
  onSelect: (folder: string) => void
}
