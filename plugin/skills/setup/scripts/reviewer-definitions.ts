import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const reviewers = ['junior-engineer', 'stickler'];
// Reviewers an earlier version installed and this one no longer has.
export const retired = ['visual-reviewer'];

// SHA-256 of every definition an earlier version shipped, by file name. A project file that matches one
// was never edited by the project, so replacing or removing it loses nothing.
const earlier: Record<string, string[]> = JSON.parse(readFileSync(new URL('./earlier-reviewers.json', import.meta.url), 'utf8'));

export type DefinitionState = 'missing' | 'current' | 'earlier-version' | 'customized';

export function bundled(file: string) {
  return readFileSync(new URL('../reviewers/' + file, import.meta.url));
}

/** Compare a project's reviewer file with the bundled one and with every earlier shipped version. */
export function definitionState(path: string, file: string, expected?: Buffer): DefinitionState {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (!entry) return 'missing';
  if (!entry.isFile()) throw new Error('Preserved existing definition at ' + path + '. Expected a real file.');
  const content = readFileSync(path);
  if (expected && content.equals(expected)) return 'current';
  return earlier[file]?.includes(createHash('sha256').update(content).digest('hex')) ? 'earlier-version' : 'customized';
}

/** The state of every current and retired reviewer file under a project's .codex/agents. */
export function reviewerStates(project: string) {
  const agents = join(project, '.codex', 'agents');
  const state = (names: string[], current: boolean) => Object.fromEntries(names.map(name => {
    const file = name + '.toml';
    return [file, definitionState(join(agents, file), file, current ? bundled(file) : undefined)];
  }));
  return { current: state(reviewers, true), retired: state(retired, false) };
}
