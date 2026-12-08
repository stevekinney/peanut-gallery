export const meta = {
  name: 'review-change',
  description: 'Review a finished change against its contract: gather the packet, run the contract and interface reviewers in parallel, and verify every finding before reporting it.',
  whenToUse: 'A committed change needs a contract review before handoff, a pull request or a merge. Pass the issue, pull request or diff range as the argument.',
  phases: [
    { title: 'Gather', detail: 'contract, base and head, diff, evidence' },
    { title: 'Review', detail: 'contract review, and interface review when a screen changed' },
    { title: 'Verify', detail: 'one independent check per finding' },
  ],
}

const PACKET = {
  type: 'object',
  required: ['ready', 'reason', 'packetPath', 'base', 'head', 'criteria', 'interfaceChanged', 'loupeAvailable'],
  properties: {
    ready: { type: 'boolean', description: 'false when there is no contract, or the base or head is ambiguous' },
    reason: { type: 'string', description: 'why the packet is not ready, or an empty string' },
    packetPath: { type: 'string', description: 'absolute path of the folder holding contract.md, diff.patch and evidence.md' },
    base: { type: 'string', description: 'full base commit hash' },
    head: { type: 'string', description: 'full head commit hash' },
    criteria: { type: 'array', items: { type: 'string' }, description: 'criterion identifiers, in order' },
    interfaceChanged: { type: 'boolean', description: 'the diff touches interface code, styles or interface copy' },
    loupeAvailable: { type: 'boolean', description: 'the loupe plugin ui-verify skill is available in this session' },
  },
}

const REVIEW = {
  type: 'object',
  required: ['verdicts', 'findings', 'notVerified'],
  properties: {
    verdicts: {
      type: 'array',
      items: {
        type: 'object',
        required: ['criterion', 'verdict', 'evidence', 'note'],
        properties: {
          criterion: { type: 'string' },
          verdict: { type: 'string', enum: ['met', 'not met', 'unverifiable', 'due later'] },
          evidence: { type: 'string' },
          note: { type: 'string' },
        },
      },
    },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title', 'criterion', 'location', 'wrongResult', 'evidence'],
        properties: {
          title: { type: 'string' },
          criterion: { type: 'string', description: 'the criterion or design row it concerns, or "unexplained change"' },
          location: { type: 'string', description: 'file and line, or capture name' },
          wrongResult: { type: 'string', description: 'the input or state and what happens instead of what was promised' },
          evidence: { type: 'string' },
        },
      },
    },
    notVerified: { type: 'array', items: { type: 'string' }, description: 'what could not be checked, each with its reason' },
  },
}

const CHECK = {
  type: 'object',
  required: ['stands', 'reason', 'correctedLocation'],
  properties: {
    stands: { type: 'boolean' },
    reason: { type: 'string' },
    correctedLocation: { type: 'string', description: 'the right file and line when the citation was misplaced, else an empty string' },
  },
}

const target = typeof args === 'string' && args.trim() ? args.trim() : 'the current branch against its base branch'

log(`Reviewing ${target}`)
phase('Gather')
const packet = await agent(
  `Assemble a review packet for ${target}. Change no project files.

Find the contract: the issue, brief or acceptance criteria this change was built against, with its decisions and exclusions. Look at the pull request description, the linked issue, and any planning drafts in the project. If you cannot find one, set ready to false and say so in reason; do not invent criteria.

Find the base and head commits in full. Unless a range was given, the base is the merge base with the project's base branch (baseBranch in .peanut-gallery.json if that file exists, otherwise the remote's default branch) and the head is the current commit. If the working tree has uncommitted changes, set ready to false: the review needs a stable candidate.

Create a new temporary folder outside the project and write three files there: contract.md (the contract, with every criterion given an identifier), diff.patch (the full diff from base to head), and evidence.md (for each criterion, the command run, its exit code and what was observed on the head commit, taken from the pull request, CI or the project's records; write "none found" where there is none). Do not run the project's test suite.

Report whether the diff touches interface code, styles or interface copy, and whether a loupe ui-verify skill is available in this session.`,
  { label: 'gather packet', schema: PACKET },
)

if (!packet || !packet.ready) {
  return { advance: false, reason: packet ? packet.reason : 'The review packet could not be assembled.' }
}

const reviewers = [
  {
    key: 'contract',
    agentType: 'peanut-gallery:stickler',
    prompt: `Review the candidate at ${packet.head} against base ${packet.base}. The packet is in ${packet.packetPath}: contract.md, diff.patch and evidence.md. Read the code at the head commit in the working tree. Give one verdict per criterion (${packet.criteria.join(', ')}). Report as findings every criterion that is not met, every departure from a constraint, every claim the evidence does not support, and every change the contract does not explain. Put anything you could not check in notVerified with its reason.`,
  },
]

if (packet.interfaceChanged && packet.loupeAvailable) {
  reviewers.push({
    key: 'interface',
    prompt: `The change from ${packet.base} to ${packet.head} touches the interface. Follow the loupe ui-verify skill to capture the changed pages and their states and to get its ui-reviewer's findings. The contract is ${packet.packetPath}/contract.md; where it cites design rows, give each row a verdict. Leave verdicts empty if there are no design rows. Report each confirmed interface problem as a finding, naming the capture. If the pages cannot be served or captured here, capture nothing, and say so in notVerified. Apart from the capture record that skill writes, change no project files.`,
  })
}

const reviews = await pipeline(
  reviewers,
  reviewer => agent(reviewer.prompt, {
    label: `review:${reviewer.key}`,
    phase: 'Review',
    schema: REVIEW,
    ...(reviewer.agentType ? { agentType: reviewer.agentType } : {}),
  }),
  (review, reviewer) => parallel(review.findings.map(finding => () =>
    agent(
      `A reviewer reported this about the change from ${packet.base} to ${packet.head}. Check it independently; do not assume it is right.

Title: ${finding.title}
Concerns: ${finding.criterion}
Location: ${finding.location}
Wrong result: ${finding.wrongResult}
Evidence: ${finding.evidence}

Open the cited code at the head commit, or the cited capture, and read ${packet.packetPath}/contract.md. The finding stands only if what it describes is really there and the contract, a recorded decision or an exclusion does not explain it. If the citation points at the wrong place but the problem is real, it stands: give the corrected location. If you cannot confirm it, it does not stand. Change no files.`,
      { label: `verify:${finding.title.slice(0, 40)}`, phase: 'Verify', schema: CHECK },
    ).then(check => ({ ...finding, source: reviewer.key, check })),
  )).then(findings => ({ review, findings })),
)

const completed = reviews.filter(Boolean)
const contract = reviews[0]
const notVerified = completed.flatMap(entry => entry.review.notVerified)
if (!contract) notVerified.push('The contract review did not run: the peanut-gallery:stickler reviewer was unavailable or failed. No other model was substituted.')
if (packet.interfaceChanged && !packet.loupeAvailable) notVerified.push('The interface was not visually verified: the loupe plugin is not installed.')
const interfaceIncomplete = packet.interfaceChanged && packet.loupeAvailable && !reviews[1]
if (interfaceIncomplete) notVerified.push('The interface review did not complete.')

const checked = completed.flatMap(entry => entry.findings)
const unchecked = checked.filter(finding => !finding.check)
for (const finding of unchecked) notVerified.push(`Finding not independently checked: ${finding.title} (${finding.location})`)

const findings = checked
  .filter(finding => finding.check && finding.check.stands)
  .map(({ check, ...finding }) => ({ ...finding, location: check.correctedLocation || finding.location, verification: check.reason }))
const dropped = checked
  .filter(finding => finding.check && !finding.check.stands)
  .map(finding => ({ title: finding.title, reason: finding.check.reason }))

const verdicts = completed.flatMap(entry => entry.review.verdicts)
// A criterion the contract reviewer never mentioned is unreviewed, not met.
const reviewed = contract ? contract.review.verdicts.map(verdict => verdict.criterion) : []
const covers = (reported, criterion) => reported === criterion || reported.startsWith(criterion + ' ') || reported.startsWith(criterion + ':') || criterion.startsWith(reported + ' ') || criterion.startsWith(reported + ':')
const unreviewed = contract ? packet.criteria.filter(criterion => !reviewed.some(reported => covers(reported, criterion))) : []
for (const criterion of unreviewed) notVerified.push(`No verdict was returned for criterion ${criterion}.`)
const blocking = verdicts.some(verdict => verdict.verdict === 'not met' || verdict.verdict === 'unverifiable')

return {
  advance: Boolean(contract) && !interfaceIncomplete && !blocking && unreviewed.length === 0 && findings.length === 0 && unchecked.length === 0,
  base: packet.base,
  head: packet.head,
  verdicts,
  findings,
  dropped,
  notVerified,
}
