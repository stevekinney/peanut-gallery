import {
  bullets,
  fields,
  firstCodeSpan,
  splitSections,
  stripCode,
} from "./readiness-markdown.ts";
import type {
  Finding,
  ProjectDraft,
  Repository,
  TicketDraft,
} from "./readiness.ts";
import {
  citedPaths,
  criteria,
  currentBehaviorFindings,
  requiredSections,
  riskValues,
  stages,
  typeValues,
} from "./readiness.ts";

export function issueFindings(
  draft: TicketDraft,
  repository: Repository,
): Finding[] {
  const findings: Finding[] = [];
  const add = (rule: string, message: string) =>
    findings.push({ rule, file: draft.file, message });
  currentBehaviorFindings(draft, add);
  const groups = new Map<string, string[]>();
  for (const label of draft.header.labels) {
    const [group, ...rest] = label.split("/");
    const value = rest.join("/");
    groups.set(group!, [...(groups.get(group!) ?? []), value]);
    const allowed =
      group === "Type" || group === "Risk"
        ? group === "Type"
          ? typeValues
          : riskValues
        : undefined;
    if (allowed && !allowed.includes(value))
      add("one-type-one-risk", `Unknown ${group} value ${value}.`);
  }
  const typeCount = groups.get("Type")?.length ?? 0;
  const workTypeCount = groups.get("Work Type")?.length ?? 0;
  if (draft.header.team === "COR") {
    if (workTypeCount !== 1 || typeCount > 0)
      add(
        "one-type-one-risk",
        "COR needs exactly one Work Type label and no Type label.",
      );
    if ((groups.get("Risk")?.length ?? 0) > 1)
      add("one-type-one-risk", "COR allows at most one Risk label.");
  } else {
    if (typeCount !== 1 || workTypeCount > 0)
      add(
        "one-type-one-risk",
        "Needs exactly one Type label and no Work Type label.",
      );
    if ((groups.get("Risk")?.length ?? 0) !== 1)
      add("one-type-one-risk", "Needs exactly one Risk label.");
  }
  for (const section of requiredSections)
    if (!draft.sections.get(section)?.trim())
      add("required-sections", `Missing or empty ${section}.`);
  const acceptanceText = draft.sections.get("Acceptance criteria") ?? "";
  const foundCriteria = criteria(draft);
  const allAcceptance = bullets(acceptanceText);
  if (
    acceptanceText
      .split("\n")
      .some((line) => line.trim() && !line.startsWith("- "))
  )
    add("numbered-criteria", "Acceptance criteria must use bullet lines.");
  if (
    foundCriteria.length === 0 ||
    foundCriteria.length !== allAcceptance.length
  )
    add(
      "numbered-criteria",
      "Every acceptance criterion needs an AC-n identifier.",
    );
  if (new Set(foundCriteria.map(({ id }) => id)).size !== foundCriteria.length)
    add(
      "numbered-criteria",
      "Acceptance criterion identifiers must be unique.",
    );
  const entries = new Map(
    [
      ...splitSections(
        draft.sections.get("Verification") ?? "",
        "### ",
      ).entries(),
    ].map(([key, value]) => [key.trim(), fields(value)]),
  );
  let latest = -1;
  for (const criterion of foundCriteria) {
    const entry = entries.get(criterion.id);
    if (!entry) {
      add(
        "verification-covers-contract",
        `${criterion.id} has no Verification entry.`,
      );
      continue;
    }
    for (const key of ["observation", "method", "due", "artifact"])
      if (!entry.get(key))
        add("verification-covers-contract", `${criterion.id} has no ${key}.`);
    const due = entry.get("due");
    const rank = stages.indexOf(due ?? "");
    if (rank < 0)
      add(
        "verification-covers-contract",
        `${criterion.id} has an unknown due stage.`,
      );
    else {
      latest = Math.max(latest, rank);
      if (rank >= 2)
        for (const key of ["trigger", "collector", "recorded in"])
          if (!entry.get(key))
            add(
              "verification-covers-contract",
              `${criterion.id} due after review needs ${key}.`,
            );
    }
  }
  for (const id of entries.keys())
    if (!foundCriteria.some((criterion) => criterion.id === id))
      add(
        "verification-covers-contract",
        `Verification has an unknown criterion ${id}.`,
      );
  const boundary = /^Boundary:\s*`?([a-z-]+)`?/mu.exec(
    draft.sections.get("Delivery boundary") ?? "",
  )?.[1];
  if (
    !boundary ||
    !["merge", "publication", "deployment", "observation"].includes(boundary) ||
    (latest >= 0 && stages.indexOf(boundary) < latest)
  )
    add(
      "verification-covers-contract",
      "Delivery boundary does not cover the last required observation.",
    );
  if (
    ![...entries.values()].some((entry) =>
      firstCodeSpan(entry.get("command") ?? ""),
    )
  )
    add("runnable-command", "No verification command is present in backticks.");
  const anchor = /^Anchor:\s*`?([0-9a-f]{7,40})`?/mu.exec(
    draft.sections.get("Current behavior") ?? "",
  )?.[1];
  if (!anchor || !repository.commitExists(anchor))
    add("anchored", "Current behavior has no existing Anchor commit.");
  for (const { path, isNew, createdBy } of citedPaths(draft)) {
    const exists = repository.pathExistsOnMain(path);
    if (!isNew && !createdBy && !exists)
      add("paths-exist", `${path} does not exist on main.`);
    if (isNew && exists)
      add("paths-exist", `${path} is marked new but already exists on main.`);
  }
  const references = /\b(?!AC-)[A-Z][A-Z0-9]*-(?:\d+|P\d+)\b/gu;
  const allRelations = new Set([
    ...draft.header.relations.blockedBy,
    ...draft.header.relations.blocks,
    ...draft.header.relations.related,
  ]);
  for (const section of draft.sections.values())
    for (const line of section.replace(/```[\s\S]*?```/gu, "").split("\n"))
      for (const match of line.matchAll(references))
        if (match[0] !== draft.header.identifier && !allRelations.has(match[0]))
          add(
            "dependencies-are-relations",
            `Cites ${match[0]} without a relation.`,
          );
  for (const [heading, body] of draft.sections)
    if (
      /\bTBD\b|\bTODO\b|\?\?\?|<(?!https?:\/\/)[A-Za-z][^<>\n]*>/u.test(
        stripCode(body),
      )
    )
      add("no-placeholders", `Section ${heading} contains a placeholder.`);
  if (draft.header.project && !draft.header.milestone)
    add("in-a-milestone", "A project issue needs a milestone.");
  if (
    draft.header.design &&
    !repository.commitExists(draft.header.design.revision)
  )
    add("pinned-design-revision", "Design revision does not exist.");
  if (
    draft.header.design &&
    !foundCriteria.some(
      ({ text }) =>
        /walkthrough/iu.test(text) &&
        draft.header.design!.rows.every((row) => text.includes(row)),
    )
  )
    add(
      "walkthrough-criterion",
      "Walkthrough criterion does not cover every design row.",
    );
  return findings;
}

export function relationGraphFindings(
  issues: readonly {header: Pick<TicketDraft["header"], "identifier" | "relations">}[],
  file: string,
): Finding[] {
  const findings: Finding[] = [];
  const add = (rule: string, message: string) =>
    findings.push({ rule, file, message });
  const known = new Map(
    issues.map((issue) => [issue.header.identifier, issue]),
  );
  for (const issue of issues) {
    for (const blocker of issue.header.relations.blockedBy) {
      const other = known.get(blocker);
      if (
        other &&
        !other.header.relations.blocks.includes(issue.header.identifier)
      )
        add(
          "relations-resolve",
          `${blocker} does not reciprocate blocked-by relation from ${issue.header.identifier}.`,
        );
    }
    for (const blocked of issue.header.relations.blocks) {
      const other = known.get(blocked);
      if (
        other &&
        !other.header.relations.blockedBy.includes(issue.header.identifier)
      )
        add(
          "relations-resolve",
          `${blocked} does not reciprocate blocks relation from ${issue.header.identifier}.`,
        );
    }
    for (const related of issue.header.relations.related) {
      const other = known.get(related);
      if (
        other &&
        !other.header.relations.related.includes(issue.header.identifier)
      )
        add(
          "relations-resolve",
          `${related} does not reciprocate related relation from ${issue.header.identifier}.`,
        );
    }
  }
  const state = new Map<string, string>();
  const visit = (id: string, path: string[]) => {
    if (state.get(id) === "done") return;
    if (state.get(id) === "visiting") {
      add(
        "no-cycles",
        `Blocked-by cycle: ${[...path.slice(path.indexOf(id)), id].join(" → ")}.`,
      );
      return;
    }
    state.set(id, "visiting");
    for (const blocker of known.get(id)?.header.relations.blockedBy ?? [])
      if (known.has(blocker)) visit(blocker, [...path, id]);
    state.set(id, "done");
  };
  for (const id of known.keys()) visit(id, []);
  return findings;
}

export function projectFindings(
  project: ProjectDraft,
  issues: readonly TicketDraft[],
): Finding[] {
  const findings: Finding[] = [];
  const add = (rule: string, file: string, message: string) =>
    findings.push({ rule, file, message });
  const known = new Map(
    issues.map((issue) => [issue.header.identifier, issue]),
  );
  const external = new Set(project.header.external ?? []);
  for (const section of [
    "Brief",
    "Current state",
    "Milestones",
    "Out of scope",
  ])
    if (!project.sections.get(section)?.trim())
      add("project-sections", project.file, `Missing or empty ${section}.`);
  for (const issue of issues) {
    if (issue.header.team !== project.header.team)
      add(
        "project-sections",
        issue.file,
        `Issue team ${issue.header.team} does not match project team ${project.header.team}.`,
      );
    if (
      issue.header.project !== undefined &&
      issue.header.project !== project.header.name
    )
      add(
        "project-sections",
        issue.file,
        `Issue project ${issue.header.project} does not match project ${project.header.name}.`,
      );
    if (
      !issue.header.milestone ||
      !project.header.milestones.includes(issue.header.milestone)
    )
      add(
        "every-issue-in-a-milestone",
        issue.file,
        "Issue is not in a project milestone.",
      );
    for (const target of [
      ...issue.header.relations.blockedBy,
      ...issue.header.relations.blocks,
      ...issue.header.relations.related,
    ])
      if (!known.has(target) && !external.has(target))
        add(
          "relations-resolve",
          issue.file,
          `Relation ${target} is not in the folder or external list.`,
        );
  }
  if (
    issues.length &&
    !issues.some((issue) => issue.header.relations.blockedBy.length === 0)
  )
    add("an-unblocked-issue", project.file, "Every issue is blocked.");
  for (const milestone of project.header.milestones) {
    const exits = issues.filter(
      (issue) => issue.header.milestone === milestone && issue.header.exit,
    );
    if (exits.length > 1)
      add(
        "one-exit-per-milestone",
        project.file,
        `Milestone ${milestone} has multiple exits.`,
      );
    const exit = exits[0];
    if (exit)
      for (const issue of issues.filter(
        (candidate) =>
          candidate.header.milestone === milestone && candidate !== exit,
      ))
        if (!exit.header.relations.blockedBy.includes(issue.header.identifier))
          add(
            "one-exit-per-milestone",
            exit.file,
            `Exit is not blocked by ${issue.header.identifier}.`,
          );
  }
  if (project.header.designRows) {
    const mapped = new Map<string, string[]>();
    for (const issue of issues)
      for (const row of issue.header.design?.rows ?? [])
        mapped.set(row, [...(mapped.get(row) ?? []), issue.header.identifier]);
    for (const row of project.header.designRows)
      if ((mapped.get(row)?.length ?? 0) !== 1)
        add(
          "design-rows-mapped-once",
          project.file,
          `Design row ${row} is not mapped exactly once.`,
        );
    for (const row of mapped.keys())
      if (!project.header.designRows.includes(row))
        add(
          "design-rows-mapped-once",
          project.file,
          `Unknown design row ${row}.`,
        );
  }
  return findings;
}
