# Question the brief

Treat the plan as a tree of decisions: each choice opens the choices that depend on it. Work through the tree in rounds, and do not draft issues until it is exhausted.

First sort every open question, because most are not the owner's to answer:

- **Settled by the code**: answer it from the repository. A fact is never a question for the owner. If finding it means reading widely, send a read-only subagent and keep its conclusion.
- **Reversible and local**: leave it with the implementer.
- **Expensive to change**, such as an interface or a persisted format: record it as a decision the owner may overturn.
- **Product, scope, priority or acceptance**: ask the owner.

Then ask in rounds. A round contains every question that can be answered now, meaning nothing it depends on is still open. A question that hangs on another question's answer waits for a later round; do not ask it early and do not guess the answer it depends on. After each round, work out again what has become askable, including questions the answers themselves raised.

Give every question a recommended answer and the reason for it, so that agreeing is the quickest reply. Ask with the host's question tool when it has one (`AskUserQuestion` in Claude Code), not in a paragraph of prose: one question per choice, two to four options, the recommended option first and marked as recommended, and each option's description saying what it changes in this codebase. That tool takes at most four questions at a time; when a round has more, ask the ones that most constrain the rest first.

While questioning, press on three things a brief tends to leave soft:

- **Words that carry more than one meaning.** When the brief uses a term loosely, or differently from the code or the project's own vocabulary, say so and propose the one meaning to use.
- **Rules that have not met an awkward case.** Test each rule with a concrete scenario at its edge: the empty list, the second attempt, two users at once, the record created before this change. Ask what should happen.
- **Claims about how things work today.** Check each against the code. Where the code disagrees, show the owner the file and ask which is intended.

Stop when no question remains that could change what gets built, every branch has been followed to its end, and nothing rests on an unstated assumption. Play the settled decisions back to the owner in one list and get their confirmation before drafting. Record each decision in the issue it settles, under Decisions; do not create a ticket or a separate document for it.

A person can also ask for this on its own, for a plan or design they already have: run this procedure against it and stop after the confirmed list.
