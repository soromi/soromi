import { groupPullRequests, repoNameOf } from '@soromi/core'

//Config
import { routes } from '@/config/router'

//Constants
import { REVIEW } from './constants/review'

//Type
import type { PullGroupId } from '@soromi/core'
import type { PullRequestComment, PullRequestSummary } from '@soromi/protocol'
import type { Href } from 'expo-router'
import type { PullSection } from './types'

/** Where one pull request is shown in full. */
export const getPullHref = (workspace: string, folder: string, number: number): Href => ({
  pathname: routes.app.pull,
  params: { name: workspace, folder, number: String(number) },
})

/** Pull requests as list sections, by what they want. A folded one keeps its heading. */
export const toSections = (
  pulls: PullRequestSummary[],
  folded: Partial<Record<PullGroupId, boolean>>,
): PullSection[] =>
  groupPullRequests(pulls).map((group) => {
    const open = !folded[group.id]

    return { ...group, open, data: open ? group.pulls : [] }
  })

export const getPullKey = (pull: PullRequestSummary): string => String(pull.number)

/** "core#412", or the number alone while the repository is not known. */
export const getPullName = (repo: string | null | undefined, number: number): string =>
  `${repo ? repoNameOf(repo) : ''}#${number}`

/** What a row says under the title after the branches: the ticket it names, if it does. */
export const getTicket = (pull: PullRequestSummary): string =>
  pull.ticket ? `${REVIEW.separator}via ${pull.ticket}` : ''

/** Remarks have no id on the wire: each is known by its place and who said it when. */
export const toRemarks = (
  comments: PullRequestComment[],
): { key: string; comment: PullRequestComment }[] =>
  comments.map((comment, index) => ({
    key: `${index}-${comment.author}-${comment.createdAt}`,
    comment,
  }))

/** The number a route carries; 0, which no pull request has, when it carries none. */
export const toPullNumber = (value: string | undefined): number => {
  const number = Number(value)

  return Number.isInteger(number) && number > 0 ? number : 0
}
