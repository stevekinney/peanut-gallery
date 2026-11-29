export interface ParsedDraft {
  header: Record<string, unknown>;
  headerError?: string;
  body: string;
  sections: Map<string, string>;
}

function splitList(value: string): unknown[] {
  const body = value.trim().replace(/^\[/u, "").replace(/\]$/u, "").trim();
  if (!body) return [];
  return body.split(",").map((item) => scalar(item.trim()));
}

function scalar(value: string): unknown {
  if (value === "true") return true;
  if (value === "false") return false;
  if (/^\[.*\]$/u.test(value)) return splitList(value);
  if (/^['"].*['"]$/u.test(value)) return value.slice(1, -1);
  return value;
}

/** Parse the deliberately small YAML subset used by tracker drafts. */
export function parseHeader(text: string): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  let nested: Record<string, unknown> | undefined;
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const match = /^(\s*)([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/u.exec(line);
    if (!match) throw new Error(`Invalid header line: ${line}`);
    const indent = match[1]?.length ?? 0;
    const key = match[2] ?? "";
    const value = match[3] ?? "";
    const target = indent === 0 ? root : nested;
    if (target && Object.hasOwn(target, key))
      throw new Error(`Duplicate header key: ${key}`);
    if (indent === 0) {
      if (!value) {
        nested = {};
        root[key] = nested;
      } else {
        nested = undefined;
        root[key] = scalar(value);
      }
    } else {
      if (!nested) throw new Error(`Unexpected indented header line: ${line}`);
      nested[key] = scalar(value);
    }
  }
  return root;
}

export function splitSections(
  text: string,
  prefix: string,
): Map<string, string> {
  const sections = new Map<string, string>();
  let current: string | undefined;
  let lines: string[] = [];
  let fenced = false;
  const flush = () => {
    if (current !== undefined) sections.set(current, lines.join("\n").trim());
  };
  for (const line of text.replace(/\r\n/gu, "\n").split("\n")) {
    if (line.trimStart().startsWith("```")) fenced = !fenced;
    if (!fenced && line.startsWith(prefix) && !line.startsWith(`${prefix}#`)) {
      flush();
      current = line.slice(prefix.length).trim();
      lines = [];
    } else lines.push(line);
  }
  flush();
  return sections;
}

export function parseMarkdownDraft(text: string): ParsedDraft {
  const normalized = text.replace(/\r\n/gu, "\n");
  const match = /^---\n([\s\S]*?)\n---\n?/u.exec(normalized);
  if (!match)
    return {
      body: normalized,
      header: {},
      headerError: "The draft has no `---` header.",
      sections: splitSections(normalized, "## "),
    };
  try {
    return {
      body: normalized.slice(match[0].length),
      header: parseHeader(match[1] ?? ""),
      sections: splitSections(normalized.slice(match[0].length), "## "),
    };
  } catch (error) {
    return {
      body: normalized,
      header: {},
      headerError: error instanceof Error ? error.message : String(error),
      sections: splitSections(normalized.slice(match[0].length), "## "),
    };
  }
}

export function bullets(section: string): string[] {
  return section
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim());
}

export function fields(section: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const bullet of bullets(section)) {
    const match = /^([A-Za-z][A-Za-z ]*):\s*(.*)$/u.exec(bullet);
    if (match) result.set(match[1]!.toLowerCase(), match[2]!.trim());
  }
  return result;
}

export function firstCodeSpan(line: string): string | undefined {
  return /`([^`\n]+)`/u.exec(line)?.[1];
}

export function stripCode(text: string): string {
  return text.replace(/```[\s\S]*?```/gu, "").replace(/`[^`\n]*`/gu, "");
}
