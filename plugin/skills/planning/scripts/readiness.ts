import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import {
  bullets,
  firstCodeSpan,
  parseMarkdownDraft,
} from "./readiness-markdown.ts";
import {
  issueFindings,
  projectFindings,
  relationGraphFindings,
} from "./readiness-rules.ts";

export interface Finding {
  rule: string;
  file: string;
  message: string;
}
export interface Repository {
  commitExists(commit: string): boolean;
  pathExistsOnBase(path: string): boolean;
}
/** Label groups the project requires on a Ready issue, from its configuration. */
export type LabelGroups = Readonly<Record<string, Readonly<{ required: boolean; values?: readonly string[] }>>>;
export interface TicketDraft {
  file: string;
  header: TicketHeader;
  sections: Map<string, string>;
}
export interface ProjectDraft {
  file: string;
  header: ProjectHeader;
  sections: Map<string, string>;
}
export interface FolderResult {
  issues: number;
  project: boolean;
  findings: Finding[];
  status?: CheckStatus;
}
export type CheckStatus = "ready" | "backlog";
export interface TicketHeader {
  id: string;
  identifier: string;
  title: string;
  team: string;
  project?: string;
  milestone?: string;
  labels: string[];
  priority?: string;
  relations: { blockedBy: string[]; blocks: string[]; related: string[] };
  exit: boolean;
  design?: { revision: string; rows: string[] };
  provisional?: boolean;
}
export interface ProjectHeader {
  id: string;
  name: string;
  team: string;
  milestones: string[];
  designRows?: string[];
  external?: string[];
}

export const requiredSections = [
  "Brief",
  "Current behavior",
  "Acceptance criteria",
  "Verification",
  "Delivery boundary",
];
export const stages = [
  "local",
  "pull-request",
  "merge-queue",
  "merge",
  "publication",
  "deployment",
  "observation",
];
const idPattern = /^[A-Z][A-Z0-9]*-(?:\d+|P\d+)$/u;
const uuidV4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function object(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
function strings(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}
function headerIssue(file: string, message: string): Finding {
  return { rule: "draft-format", file, message };
}
function headerString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function ticketHeader(value: Record<string, unknown>): TicketHeader | string {
  const relation = object(value.relations) ?? {};
  const design = object(value.design);
  if (
    !uuidV4.test(String(value.id ?? "")) ||
    !idPattern.test(String(value.identifier ?? "")) ||
    !headerString(value.title) ||
    !/^[A-Z][A-Z0-9]*$/u.test(String(value.team ?? "")) ||
    !strings(value.labels)
  )
    return "Header must contain a UUIDv4 id, identifier, title, team, and labels.";
  if (!value.labels.every((label) => label.trim().length > 0))
    return "Labels must be non-empty.";
  const team = String(value.team);
  if (String(value.identifier).split("-")[0] !== team)
    return "Identifier prefix must match team.";
  if (value.project !== undefined && !headerString(value.project))
    return "Project must be non-empty when present.";
  if (value.milestone !== undefined && !headerString(value.milestone))
    return "Milestone must be non-empty when present.";
  if (
    !object(value.relations) ||
    !strings(relation.blockedBy) ||
    !strings(relation.blocks) ||
    !strings(relation.related)
  )
    return "Relations must contain blockedBy, blocks, and related arrays.";
  const relations = {
    blockedBy: strings(relation.blockedBy) ? relation.blockedBy : [],
    blocks: strings(relation.blocks) ? relation.blocks : [],
    related: strings(relation.related) ? relation.related : [],
  };
  if (
    ![...relations.blockedBy, ...relations.blocks, ...relations.related].every(
      (id) => idPattern.test(id),
    )
  )
    return "Relations must contain issue identifiers.";
  const parsed: TicketHeader = {
    id: value.id as string,
    identifier: value.identifier as string,
    title: value.title as string,
    team: value.team as string,
    labels: value.labels,
    relations,
    exit: value.exit === true,
  };
  if (value.provisional !== undefined && typeof value.provisional !== "boolean")
    return "Provisional must be boolean when present.";
  if (value.provisional === true && !/^[A-Z][A-Z0-9]*-P\d+$/u.test(String(value.identifier)))
    return "Provisional identifiers must use TEAM-Pnumber syntax.";
  if (/^[A-Z][A-Z0-9]*-P\d+$/u.test(String(value.identifier))) parsed.provisional = true;
  if (value.project !== undefined) parsed.project = value.project as string;
  if (value.milestone !== undefined)
    parsed.milestone = value.milestone as string;
  if (design) {
    if (
      !headerString(design.revision) ||
      !strings(design.rows) ||
      design.rows.length === 0
    )
      return "Design needs a revision and at least one row.";
    parsed.design = { revision: design.revision, rows: design.rows };
  }
  return parsed;
}

function projectHeader(value: Record<string, unknown>): ProjectHeader | string {
  if (
    !uuidV4.test(String(value.id ?? "")) ||
    !headerString(value.name) ||
    !/^[A-Z][A-Z0-9]*$/u.test(String(value.team ?? "")) ||
    !strings(value.milestones) ||
    value.milestones.length === 0
  )
    return "Project header needs UUIDv4 id, name, team, and milestones.";
  if (
    value.external !== undefined &&
    (!strings(value.external) ||
      !value.external.every((id) => idPattern.test(id)))
  )
    return "Project external relations must be issue identifiers.";
  if (value.designRows !== undefined && !strings(value.designRows))
    return "Project designRows must be an array.";
  return {
    id: value.id as string,
    name: value.name as string,
    team: value.team as string,
    milestones: value.milestones,
    ...(strings(value.designRows) ? { designRows: value.designRows } : {}),
    ...(strings(value.external) ? { external: value.external } : {}),
  };
}

export function criteria(draft: TicketDraft): { id: string; text: string }[] {
  const result: { id: string; text: string }[] = [];
  for (const line of bullets(draft.sections.get("Acceptance criteria") ?? "")) {
    const match = /^\**(AC-\d+)\**:\s*(.+)$/u.exec(line);
    if (match) result.push({ id: match[1]!, text: match[2]! });
  }
  return result;
}
export function citedPaths(
  draft: TicketDraft,
): { path: string; isNew: boolean; createdBy?: string }[] {
  const result: { path: string; isNew: boolean; createdBy?: string }[] = [];
  for (const heading of ["Files", "Current behavior"]) {
    for (const line of bullets(draft.sections.get(heading) ?? "")) {
      const path = firstCodeSpan(line);
      if (path) {
        const createdBy = heading === "Files" ? /\(created by ([A-Z][A-Z0-9]*-(?:\d+|P\d+))\)/u.exec(line)?.[1] : undefined;
        result.push({ path: path.replace(/\/$/u, ""), isNew: /\(new\)/u.test(line), ...(createdBy ? { createdBy } : {}) });
      }
    }
  }
  return result;
}
export function currentBehaviorFindings(
  draft: TicketDraft,
  add: (rule: string, message: string) => void,
): void {
  const claims = bullets(draft.sections.get("Current behavior") ?? "");
  if (claims.length === 0)
    add("anchored", "Current behavior has no claim bullet.");
  for (const claim of claims) {
    const spans = [...claim.matchAll(/`([^`\n]+)`/gu)].map(
      (match) => match[1]!,
    );
    if (!spans[0])
      add(
        "anchored",
        "Every current-behavior claim must name its path in backticks.",
      );
    if (!spans[1])
      add(
        "anchored",
        `Current-behavior claim for ${spans[0] ?? "an unknown path"} names no symbol.`,
      );
    if (!/\((?:verified|assumed)\)/u.test(claim))
      add(
        "anchored",
        `Current-behavior claim for ${spans[0] ?? "an unknown path"} is neither verified nor assumed.`,
      );
  }
}

export function checkDraftTexts(
  files: readonly { file: string; text: string }[],
  repository: Repository,
  options: { status?: CheckStatus; labelGroups?: LabelGroups } = {},
): FolderResult {
  const status = options.status ?? "ready";
  const labelGroups = options.labelGroups ?? {};
  const findings: Finding[] = [];
  const issues: TicketDraft[] = [];
  let project: ProjectDraft | undefined;
  for (const { file, text } of files) {
    const parsed = parseMarkdownDraft(text);
    if (parsed.headerError) {
      findings.push(headerIssue(file, parsed.headerError));
      continue;
    }
    const header =
      basename(file) === "project.md"
        ? projectHeader(parsed.header)
        : ticketHeader(parsed.header);
    if (typeof header === "string") {
      findings.push(headerIssue(file, header));
      continue;
    }
    if (basename(file) === "project.md")
      project = {
        file,
        header: header as ProjectHeader,
        sections: parsed.sections,
      };
    else
      issues.push({
        file,
        header: header as TicketHeader,
        sections: parsed.sections,
      });
  }
  const issuePrefixes = new Set([
    ...issues.map(issue => issue.header.identifier.split("-")[0]!),
    ...(project?.header.external ?? []).map(id => id.split("-")[0]!),
    ...issues.flatMap(issue => Object.values(issue.header.relations).flat().map(id => id.split("-")[0]!)),
  ]);
  const identifiers = new Set<string>();
  const uuids = new Set<string>();
  for (const issue of issues) {
    if (identifiers.has(issue.header.identifier))
      findings.push(
        headerIssue(
          issue.file,
          `Duplicate identifier ${issue.header.identifier}.`,
        ),
      );
    if (uuids.has(issue.header.id.toLowerCase()))
      findings.push(
        headerIssue(issue.file, `Duplicate UUID ${issue.header.id}.`),
      );
    identifiers.add(issue.header.identifier);
    uuids.add(issue.header.id.toLowerCase());
    if (status === "ready") findings.push(...issueFindings(issue, repository, issuePrefixes, labelGroups));
  }
  const byIdentifier = new Map(issues.map((issue) => [issue.header.identifier, issue]));
  for (const issue of issues) {
    for (const cited of citedPaths(issue)) {
      if (!cited.createdBy) continue;
      const creator = byIdentifier.get(cited.createdBy);
      if (!creator) {
        findings.push({ rule: "paths-created-by", file: issue.file, message: `${cited.path} names missing creator ${cited.createdBy}.` });
        continue;
      }
      if (creator.header.identifier === issue.header.identifier) {
        findings.push({ rule: "paths-created-by", file: issue.file, message: `${cited.path} cannot name itself as its creator.` });
        continue;
      }
      if (!issue.header.relations.blockedBy.includes(creator.header.identifier)) {
        findings.push({ rule: "paths-created-by", file: issue.file, message: `${cited.path} creator ${cited.createdBy} must be a native blocked-by relation.` });
      }
      const declared = citedPaths(creator).find((path) => path.path === cited.path && path.isNew);
      if (!declared)
        findings.push({ rule: "paths-created-by", file: issue.file, message: `${cited.path} must be declared as (new) by ${cited.createdBy}.` });
    }
  }
  if (project) {
    if (uuids.has(project.header.id.toLowerCase()))
      findings.push(
        headerIssue(project.file, `Duplicate UUID ${project.header.id}.`),
      );
    uuids.add(project.header.id.toLowerCase());
    const allowed = new Set([...byIdentifier.keys(), ...(project.header.external ?? [])]);
    for (const issue of issues) {
      for (const target of Object.values(issue.header.relations).flat()) {
        if (!allowed.has(target)) findings.push({ rule: "relations-resolve", file: issue.file, message: `Relation ${target} is not in the folder or external list.` });
      }
    }
    if (status === "ready") findings.push(...projectFindings(project, issues));
  }
  if (issues.length) findings.push(...relationGraphFindings(issues, project?.file ?? issues[0]!.file));
  return { issues: issues.length, project: project !== undefined, findings, status };
}
export function folderPrecondition(folder: string, helpers: readonly string[] = []): string | undefined {
  if (!existsSync(folder) || !statSync(folder).isDirectory())
    return `${folder} is not a folder.`;
  const helperNames = new Set(helpers.map((helper) => basename(helper)));
  if (!readdirSync(folder).some((name) => name.endsWith(".md") && name !== "project.md" && !helperNames.has(name)))
    return `${folder} holds no issue drafts.`;
  return undefined;
}
export function checkDraftsFolder(
  folder: string,
  repository: Repository,
  options: { status?: CheckStatus; helpers?: readonly string[]; labelGroups?: LabelGroups } = {},
): FolderResult {
  const helperNames = new Set((options.helpers ?? []).map((helper) => basename(helper)));
  return checkDraftTexts(
    readdirSync(folder)
      .filter((name) => name.endsWith(".md") && !helperNames.has(name))
      .sort()
      .map((name) => ({
        file: join(folder, name),
        text: readFileSync(join(folder, name), "utf8"),
      })),
    repository,
    options,
  );
}
function gitSucceeds(root: string, args: string[]): boolean {
  try {
    execFileSync("git", ["-C", root, ...args], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
function gitOutput(root: string, args: string[]): string | undefined {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
}
/**
 * The base the drafts are checked against: the configured branch, else the remote's default
 * branch, else a local main or master. The remote copy is preferred because it is the shared base.
 */
export function resolveBaseReference(root: string, configured?: string): string | undefined {
  const remoteDefault = gitOutput(root, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  const candidates = configured
    ? ["origin/" + configured, configured]
    : [remoteDefault, "origin/main", "main", "origin/master", "master"];
  return candidates.find((ref): ref is string => Boolean(ref) && baseReferenceExists(root, ref!));
}
export function baseReferenceExists(root: string, reference: string): boolean {
  return gitSucceeds(root, [
    "rev-parse",
    "--verify",
    "--quiet",
    `${reference}^{commit}`,
  ]);
}
export function gitRepository(root: string, baseReference: string): Repository {
  return {
    commitExists: (commit) =>
      /^[0-9a-f]{7,40}$/u.test(commit) &&
      gitSucceeds(root, ["cat-file", "-e", `${commit}^{commit}`]),
    pathExistsOnBase: (path) =>
      !path.startsWith("-") &&
      gitSucceeds(root, ["cat-file", "-e", `${baseReference}:${path}`]),
  };
}
