// The combined result as the panel shows it: round 1's groups with the
// debate's outcome applied. The panel draws these entries and reconciled.md
// is written from them, so the saved file says what the panel said.

import type { AgentName, DebateItem, Finding, Group, Review, Severity } from '../types'
import { AGENT_NAMES, other } from './debate'
import { targetLabel } from './target'

export type Section = 'disputed' | 'conflict' | 'agree' | 'one-sided' | 'withdrawn'
export type Source = 'Both' | 'Claude' | 'Codex'

export type Entry = {
  section: Section
  severity: Severity
  source: Source
  note: string | null
  title: string
  place: string
  // `agent` is whose words the line holds, for its colour.
  lines: Array<{ who: string; agent: AgentName; text: string }>
}

export const SECTION_TITLE: Record<Section, string> = {
  disputed: '⚔ Still disputed after the debate',
  conflict: '✗ Conflicts',
  agree: '⇄ Both agree',
  'one-sided': 'One reviewer only',
  withdrawn: '↩ Withdrawn in the debate',
}
export const SECTION_ORDER: Section[] = ['disputed', 'conflict', 'agree', 'one-sided', 'withdrawn']
export const RANK: Record<Severity, number> = { critical: 3, major: 2, minor: 1 }

export const MATCHED_BY_LINE = 'Matched by line only, with no conflict check: the matching step did not answer.'

export function where(f: Finding): string {
  if (f.line === null) return f.file
  return `${f.file}:${f.line}${f.end_line && f.end_line !== f.line ? `-${f.end_line}` : ''}`
}

export const verdictText = (verdict: string) => verdict.replace('_', ' ')

function itemFor(group: Group, items: DebateItem[]): DebateItem | undefined {
  return items.find(item => (item.author === 'claude' ? group.claude : group.codex).includes(item.findingIds[0] ?? ''))
}

export function entries(review: Review): Entry[] {
  const outputs = { claude: review.agents.claude.output!, codex: review.agents.codex.output! }
  const list: Entry[] = []
  for (const group of review.result.groups) {
    const found = [
      ...group.claude.map(id => ({ agent: 'claude' as const, f: outputs.claude.findings.find(x => x.id === id) })),
      ...group.codex.map(id => ({ agent: 'codex' as const, f: outputs.codex.findings.find(x => x.id === id) })),
    ].filter((x): x is { agent: AgentName; f: Finding } => Boolean(x.f))
    const first = found[0]
    if (!first) continue
    const item = itemFor(group, review.debate.items)
    const author: AgentName = group.claude.length ? 'claude' : 'codex'
    let section: Section = group.kind === 'agree' ? 'agree' : group.kind === 'conflict' ? 'conflict' : 'one-sided'
    let note: string | null = null
    if (item?.resolution === 'confirmed') {
      section = 'agree'
      note = `confirmed by ${AGENT_NAMES[other(author)]} in the debate`
    } else if (item?.resolution === 'disputed') section = 'disputed'
    else if (item?.resolution === 'withdrawn') section = 'withdrawn'

    const lines: Entry['lines'] = found.map(({ agent, f }) => ({
      who: `${AGENT_NAMES[agent]} ${f.id}`, agent,
      text: `${f.explanation}${f.suggestion ? `  Fix: ${f.suggestion}` : ''}`,
    }))
    if (group.conflictNote) {
      lines.push({ who: `${AGENT_NAMES[other(author)]} judged fine`, agent: other(author), text: group.conflictNote })
    }
    if (item?.response) {
      lines.push({ who: `${AGENT_NAMES[other(item.author)]}, debate 1`, agent: other(item.author), text: `${item.response.stance}: ${item.response.evidence}` })
    }
    if (item?.rebuttal) {
      lines.push({ who: `${AGENT_NAMES[item.author]}, debate 2`, agent: item.author, text: `${item.rebuttal.stance}: ${item.rebuttal.evidence}` })
    }
    list.push({
      section, severity: group.severity, note,
      source: group.kind === 'agree' || item?.resolution === 'confirmed' ? 'Both' : AGENT_NAMES[author] as Source,
      title: first.f.title, place: where(first.f), lines,
    })
  }
  return list.sort((a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section) || RANK[b.severity] - RANK[a.severity])
}

function verifyText(review: Review): string {
  const { verify } = review
  if (verify.status === 'skipped') return verify.note ?? 'skipped'
  const steps = verify.steps.map(step => {
    const glyph = { pending: '○', running: '●', passed: '✓', failed: '✗' }[step.status]
    return `${glyph} ${step.name}${step.summary ? ` (${step.summary})` : ''}`
  })
  return [...steps, ...(verify.note ? [verify.note] : [])].join(' · ')
}

// reconciled.md: the panel's combined view, every entry in full.
export function combinedMarkdown(review: Review): string {
  const claude = review.agents.claude.output!
  const codex = review.agents.codex.output!
  const out: string[] = [
    `# ${review.repoName} ${targetLabel(review)}: ${review.title}`,
    '',
    `**Claude:** ${verdictText(claude.verdict)} · ${claude.findings.length} findings  `,
    `**Codex:** ${verdictText(codex.verdict)} · ${codex.findings.length} findings  `,
  ]
  if (review.verify.status !== 'pending') out.push(`**Verify:** ${verifyText(review)}  `)
  if (review.debate.status === 'skipped') out.push(`**Debate:** ${review.debate.note ?? 'skipped'}  `)
  if (!review.result.isModelMatched) out.push('', `> ${MATCHED_BY_LINE}`)

  const all = entries(review)
  for (const section of SECTION_ORDER) {
    const inSection = all.filter(e => e.section === section)
    if (!inSection.length) continue
    out.push('', `## ${SECTION_TITLE[section]} (${inSection.length})`)
    for (const entry of inSection) {
      const title = section === 'withdrawn' ? `~~${entry.title}~~` : entry.title
      out.push('', `### ${entry.severity.toUpperCase()} · ${entry.source} · ${title}`, '', `\`${entry.place}\`${entry.note ? ` · *${entry.note}*` : ''}`, '')
      entry.lines.forEach(line => out.push(`- **${line.who}:** ${line.text}`))
    }
  }
  return `${out.join('\n')}\n`
}
