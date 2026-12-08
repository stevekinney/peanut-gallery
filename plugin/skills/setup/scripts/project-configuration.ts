import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The one file a project uses to tell Peanut Gallery about itself. Every field is optional. */
export const configurationFile = '.peanut-gallery.json';

export type MergeMethod = 'squash' | 'merge' | 'rebase';
export type RequiredBot = Readonly<{
  id: string;
  logins: readonly string[];
  marker: string;
  receipt: Readonly<{ path: readonly string[]; status: string; revision: string; completed: string }>;
}>;
export type LabelGroup = Readonly<{ required: boolean; values?: readonly string[] }>;
export type BoundedModel = Readonly<{ model?: string; effort: string }>;
export type ProjectConfiguration = Readonly<{
  baseBranch?: string;
  merge: Readonly<{ method: MergeMethod; requiredChecks?: readonly string[]; requiredBots: readonly RequiredBot[] }>;
  tracker: Readonly<{
    states: Readonly<{ backlog: string; ready: string }>;
    labelGroups: Readonly<Record<string, LabelGroup>>;
  }>;
  models: Readonly<{ claude: BoundedModel; codex: BoundedModel }>;
}>;

/**
 * Defaults name nothing about any one project. The Claude default is a model alias the host
 * resolves; the Codex default leaves the model to the host's own configuration.
 */
export const defaultConfiguration: ProjectConfiguration = Object.freeze({
  merge: Object.freeze({ method: 'squash', requiredBots: Object.freeze([]) }),
  tracker: Object.freeze({ states: Object.freeze({ backlog: 'Backlog', ready: 'Ready' }), labelGroups: Object.freeze({}) }),
  models: Object.freeze({ claude: Object.freeze({ model: 'haiku', effort: 'low' }), codex: Object.freeze({ effort: 'low' }) }),
});

function fail(message: string): never {
  throw new Error(configurationFile + ': ' + message);
}

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(label + ' must be an object');
  return value as Record<string, unknown>;
}

function text(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(label + ' must be a nonempty string');
  return value;
}

function texts(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) fail(label + ' must be an array');
  return value.map((item, index) => text(item, label + '[' + index + ']'));
}

function known(value: Record<string, unknown>, label: string, keys: readonly string[]) {
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail('unknown key ' + label + key);
}

const botLogin = (login: string) => login.toLowerCase().replace(/\[bot\]$/u, '');

function requiredBots(value: unknown): RequiredBot[] {
  if (!Array.isArray(value)) fail('merge.requiredBots must be an array');
  const ids = new Set<string>();
  const authors = new Set<string>();
  return value.map((entry, index) => {
    const label = 'merge.requiredBots[' + index + ']';
    const bot = object(entry, label);
    known(bot, label + '.', ['id', 'logins', 'marker', 'receipt']);
    const id = text(bot.id, label + '.id');
    if (!/^[a-z][a-z0-9-]*$/u.test(id)) fail(label + '.id must be lowercase letters, digits and hyphens');
    if (ids.has(id)) fail('duplicate required bot ' + id);
    ids.add(id);
    const logins = texts(bot.logins, label + '.logins');
    if (!logins.length) fail(label + '.logins must name at least one account');
    for (const login of new Set(logins.map(botLogin))) {
      if (authors.has(login)) fail('required bots must have distinct publishing accounts');
      authors.add(login);
    }
    const receipt = object(bot.receipt, label + '.receipt');
    known(receipt, label + '.receipt.', ['path', 'status', 'revision', 'completed']);
    const path = texts(receipt.path, label + '.receipt.path');
    if (!path.length) fail(label + '.receipt.path must name at least one key');
    return { id, logins, marker: text(bot.marker, label + '.marker'), receipt: {
      path, status: text(receipt.status, label + '.receipt.status'),
      revision: text(receipt.revision, label + '.receipt.revision'),
      completed: text(receipt.completed, label + '.receipt.completed'),
    } };
  });
}

function boundedModel(value: unknown, label: string, fallback: BoundedModel): BoundedModel {
  if (value === undefined) return fallback;
  const model = object(value, label);
  known(model, label + '.', ['model', 'effort']);
  return {
    ...(model.model !== undefined ? { model: text(model.model, label + '.model') } : fallback.model ? { model: fallback.model } : {}),
    effort: model.effort === undefined ? fallback.effort : text(model.effort, label + '.effort'),
  };
}

/** Validate parsed JSON and fill in defaults. Unknown keys are refused so a typo cannot silently drop a requirement. */
export function parseConfiguration(value: unknown): ProjectConfiguration {
  const root = object(value, 'the document');
  known(root, '', ['baseBranch', 'merge', 'tracker', 'models']);
  const merge = root.merge === undefined ? {} : object(root.merge, 'merge');
  known(merge, 'merge.', ['method', 'requiredChecks', 'requiredBots']);
  const method = merge.method ?? defaultConfiguration.merge.method;
  if (method !== 'squash' && method !== 'merge' && method !== 'rebase') fail('merge.method must be squash, merge or rebase');
  const tracker = root.tracker === undefined ? {} : object(root.tracker, 'tracker');
  known(tracker, 'tracker.', ['states', 'labelGroups']);
  const states = tracker.states === undefined ? {} : object(tracker.states, 'tracker.states');
  known(states, 'tracker.states.', ['backlog', 'ready']);
  const groups = tracker.labelGroups === undefined ? {} : object(tracker.labelGroups, 'tracker.labelGroups');
  const labelGroups: Record<string, LabelGroup> = {};
  for (const [name, entry] of Object.entries(groups)) {
    const label = 'tracker.labelGroups.' + name;
    if (!name.trim() || name.includes('/')) fail(label + ' is not a valid group name');
    const group = object(entry, label);
    known(group, label + '.', ['required', 'values']);
    if (group.required !== undefined && typeof group.required !== 'boolean') fail(label + '.required must be a boolean');
    labelGroups[name] = { required: group.required === true,
      ...(group.values !== undefined ? { values: texts(group.values, label + '.values') } : {}) };
  }
  const models = root.models === undefined ? {} : object(root.models, 'models');
  known(models, 'models.', ['claude', 'codex']);
  return {
    ...(root.baseBranch !== undefined ? { baseBranch: text(root.baseBranch, 'baseBranch') } : {}),
    merge: { method,
      ...(merge.requiredChecks !== undefined ? { requiredChecks: texts(merge.requiredChecks, 'merge.requiredChecks') } : {}),
      requiredBots: merge.requiredBots === undefined ? [] : requiredBots(merge.requiredBots) },
    tracker: {
      states: {
        backlog: states.backlog === undefined ? defaultConfiguration.tracker.states.backlog : text(states.backlog, 'tracker.states.backlog'),
        ready: states.ready === undefined ? defaultConfiguration.tracker.states.ready : text(states.ready, 'tracker.states.ready'),
      },
      labelGroups,
    },
    models: {
      claude: boundedModel(models.claude, 'models.claude', defaultConfiguration.models.claude),
      codex: boundedModel(models.codex, 'models.codex', defaultConfiguration.models.codex),
    },
  };
}

export function parseConfigurationText(source: string): ProjectConfiguration {
  let value: unknown;
  try { value = JSON.parse(source); } catch { fail('is not valid JSON'); }
  return parseConfiguration(value);
}

/** Read the configuration from a checkout. A missing file means the defaults. */
export function loadConfiguration(root: string): ProjectConfiguration {
  const path = join(root, configurationFile);
  return existsSync(path) ? parseConfigurationText(readFileSync(path, 'utf8')) : defaultConfiguration;
}

/** The Git worktree root that holds the configuration, or the starting directory outside a repository. */
export function projectRoot(start = process.cwd()): string {
  try {
    return execFileSync('git', ['-C', start, 'rev-parse', '--show-toplevel'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trimEnd();
  } catch {
    return start;
  }
}
