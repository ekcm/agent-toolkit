// What a review is of: a pull request, or a branch that has no PR yet.

import type { Review } from '../types'

type Target = Pick<Review, 'pr' | 'branch'>

// How the panel and the saved report name the review: "#19" or "⎇ feat/login".
export const targetLabel = (review: Target): string => (review.pr !== null ? `#${review.pr}` : `⎇ ${review.branch}`)

// How the prompts name it: "pull request #19" or "branch feat/login".
export const targetSubject = (review: Target): string =>
  (review.pr !== null ? `pull request #${review.pr}` : `branch ${review.branch}`)

// The folder and ref name of a branch review; branch names may hold slashes.
export const branchSlug = (branch: string): string => `branch-${branch.replace(/[^\w.-]+/g, '-')}`
