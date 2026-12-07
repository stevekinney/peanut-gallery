import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

type Run = (program: string, args: string[], input?: string) => { status: number | null; stdout: string; stderr?: string };
type Actor = (username: string, password: string) => Promise<string>;

const login = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i;
const remotePatterns = [
  { transport: 'https', pattern: /^https:\/\/github\.com\/([a-z\d-]+\/(?!\.{1,2}(?:\.git)?$)[a-z\d_.-]+?)(?:\.git)?\/?$/i },
  { transport: 'ssh', pattern: /^(?:ssh:\/\/)?git@github\.com[:/]([a-z\d-]+\/(?!\.{1,2}(?:\.git)?$)[a-z\d_.-]+?)(?:\.git)?\/?$/i },
] as const;

/**
 * Confirm that a push from this checkout and a GitHub CLI write would act as the same account,
 * and that the account may push. Everything is read from the checkout and the signed-in tools.
 */
export async function checkIdentity(run: Run, credentialActor: Actor, expectedLogin?: string,
  environment: Record<string, string | undefined> = process.env, netrcFiles: string[] = []) {
  const refuse = (message: string) => ({ code: 3, message });
  if (expectedLogin !== undefined && !login.test(expectedLogin)) return { code: 2, message: 'The expected login is not a GitHub login.' };
  const remote = run('git', ['remote', 'get-url', '--push', '--all', 'origin']);
  const url = remote.stdout.trim();
  if (remote.status !== 0 || !url) return refuse('This checkout has no origin remote to push to.');
  if (url.includes('\n')) return refuse('origin has more than one push URL. Keep one so the destination is unambiguous.');
  const match = remotePatterns.map(({ transport, pattern }) => ({ transport, repository: pattern.exec(url)?.[1] }))
    .find(candidate => candidate.repository);
  if (!match?.repository) return refuse('origin does not push to a github.com repository. This check covers github.com only.');
  const { transport, repository } = match;

  const cli = run('gh', ['api', '--hostname', 'github.com', 'user', '--jq', '.login']);
  const cliLogin = cli.stdout.trim().toLowerCase();
  if (cli.status !== 0 || !login.test(cliLogin)) return refuse('The GitHub CLI is not signed in to github.com. Run `gh auth login`.');
  if (expectedLogin && cliLogin !== expectedLogin.toLowerCase()) {
    return refuse('The GitHub CLI is signed in as ' + cliLogin + ', not ' + expectedLogin.toLowerCase() + '.');
  }

  let gitLogin: string;
  if (transport === 'ssh') {
    // GitHub greets an SSH key's account by name and then closes the session, so the exit status is nonzero.
    // Probe with the SSH command Git itself would run, in Git's order of precedence, because that command can select the key.
    const probe = ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', 'git@github.com'];
    const configured = run('git', ['config', '--get', 'core.sshCommand']);
    if (configured.status !== 0 && configured.status !== 1) return refuse('Could not read Git\'s core.sshCommand setting, so the pushing account cannot be established.');
    const command = environment.GIT_SSH_COMMAND || (configured.status === 0 ? configured.stdout.trim() : '');
    const greeting = command
      ? run('sh', ['-c', command + ' "$@"', 'ssh', ...probe])
      : run(environment.GIT_SSH || 'ssh', probe);
    const greeted = /^Hi ([^\s!]+)!/m.exec(greeting.stdout + '\n' + (greeting.stderr ?? ''))?.[1];
    if (!greeted) return refuse('Could not authenticate to github.com over SSH with the current key.');
    gitLogin = greeted.toLowerCase();
  } else {
    for (const setting of ['http.extraHeader', 'http.cookieFile']) {
      const configured = run('git', ['config', '--get-urlmatch', setting, url]);
      if (configured.status !== 1) return refuse('Git sends its own HTTP ' + setting.slice(5) + ' for this remote, so the pushing account cannot be established.');
    }
    // Git's HTTP transport reads netrc itself, apart from the credential helper, so an entry there can decide who pushes.
    if (netrcFiles.some(content => /(?:^|\s)(?:machine\s+github\.com|default)(?:\s|$)/i.test(content))) {
      return refuse('A netrc file holds credentials that apply to github.com, so the pushing account cannot be established. Remove that entry.');
    }
    const credential = run('git', ['credential', 'fill'], 'url=' + url + '\n\n');
    const fields = new Map(credential.stdout.split('\n').map(line => {
      const equals = line.indexOf('=');
      return [line.slice(0, equals), line.slice(equals + 1)] as const;
    }));
    const username = fields.get('username');
    const password = fields.get('password');
    if (credential.status !== 0 || !username || !password || fields.has('authtype') ||
        fields.has('credential') || username.includes(':')) {
      return refuse('Git has no stored HTTPS credential for this remote. Run `gh auth setup-git` or configure a credential helper.');
    }
    try {
      gitLogin = (await credentialActor(username, password)).toLowerCase();
    } catch {
      return { code: 4, message: 'GitHub could not verify the Git HTTPS credential.' };
    }
  }
  if (gitLogin !== cliLogin) {
    return refuse('Git would push as ' + gitLogin + ' but the GitHub CLI is signed in as ' + cliLogin + '. Make them the same account.');
  }

  const permission = run('gh', ['api', '--hostname', 'github.com', 'repos/' + repository, '--jq', '.permissions.push']);
  if (permission.status !== 0) return { code: 4, message: 'GitHub could not report ' + cliLogin + '’s access to ' + repository + '.' };
  if (permission.stdout.trim() !== 'true') return refuse(cliLogin + ' cannot push to ' + repository + '.');
  return { code: 0, message: 'Git (' + transport + ') and the GitHub CLI both act as ' + cliLogin + ', who can push to ' + repository + '.' };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const usage = 'Usage: node check-push-identity.ts [--login <expected-github-login>]\nRun it from the checkout you are about to push.';
  let expected: string | undefined;
  let help = false;
  try {
    const { values } = parseArgs({ options: { login: { type: 'string' }, help: { type: 'boolean' } } });
    expected = values.login;
    help = values.help === true;
  } catch {
    console.error(usage);
    process.exit(2);
  }
  if (help) {
    console.log(usage);
  } else {
    const result = await checkIdentity((program, argv, input) => {
      const { status, stdout, stderr } = spawnSync(program, argv, { input, encoding: 'utf8', timeout: 20_000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'false', SSH_ASKPASS: 'false',
          GCM_INTERACTIVE: 'never', GH_PROMPT_DISABLED: '1' }, stdio: ['pipe', 'pipe', 'pipe'] });
      return { status, stdout: stdout ?? '', stderr: stderr ?? '' };
    }, async (username, password) => {
      const response = await fetch('https://api.github.com/user', {
        headers: { Authorization: 'Basic ' + Buffer.from(username + ':' + password).toString('base64'),
          'User-Agent': 'peanut-gallery-identity-check' }, redirect: 'error', signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error('Authentication failed');
      const data = await response.json();
      if (typeof data.login !== 'string') throw new Error('Missing login');
      return data.login;
    }, expected, process.env, [process.env.NETRC, join(homedir(), '.netrc'), join(homedir(), '_netrc')].flatMap(path => {
      if (!path) return [];
      try { return [readFileSync(path, 'utf8')]; } catch { return []; }
    }));
    console.log(result.message);
    process.exitCode = result.code;
  }
}
