import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

type Policy = { repository?: string; owner?: string };
type Run = (program: string, args: string[], input?: string) => { status: number | null; stdout: string };
type Actor = (username: string, password: string) => Promise<string>;

const login = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i;
const repositoryName = /^[a-z\d-]+\/(?!\.{1,2}$)[a-z\d_.-]+$/i;

export async function checkIdentity(repository: string, policy: Policy, run: Run, credentialActor: Actor) {
  const refuse = (message: string) => ({ code: 3, message });
  const owner = policy.owner?.toLowerCase();
  if (!repositoryName.test(repository) || repository.toLowerCase() !== policy.repository?.toLowerCase() ||
      !owner || !login.test(owner)) {
    return refuse('Configure the owner-approved repository and approved GitHub login in the launch environment.');
  }
  const remote = run('git', ['remote', 'get-url', '--push', '--all', 'origin']);
  const url = remote.stdout.trim();
  const expected = 'https://github.com/' + repository.toLowerCase();
  if (remote.status !== 0 || ![expected, expected + '.git'].includes(url.toLowerCase())) {
    return refuse('Expected one github.com HTTPS push URL for origin matching the approved repository.');
  }
  for (const setting of ['http.extraHeader', 'http.cookieFile']) {
    const configured = run('git', ['config', '--get-urlmatch', setting, url]);
    if (configured.status !== 1) return refuse('Cannot establish credential-helper authentication with the current Git HTTP configuration.');
  }
  const cli = run('gh', ['api', '--hostname', 'github.com', 'user', '--jq', '.login']);
  const cliLogin = cli.stdout.trim().toLowerCase();
  if (cli.status !== 0 || cliLogin !== owner) {
    return refuse('The GitHub CLI did not authenticate as the configured owner.');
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
    return refuse('Cannot verify the Git HTTPS credential. Use the approved repository credential helper.');
  }
  try {
    if ((await credentialActor(username, password)).toLowerCase() !== cliLogin) {
      return refuse('Git push would authenticate as a different user. Check the repository credential helper.');
    }
  } catch {
    return { code: 4, message: 'GitHub could not verify the Git HTTPS credential.' };
  }
  return { code: 0, message: 'Verified Git and GitHub CLI identity ' + cliLogin + ' for ' + repository + '.' };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !repositoryName.test(args[0])) {
    console.error('Usage: node check-push-identity.ts owner/repository');
    process.exitCode = 2;
  } else if (process.env.NETRC || ['.netrc', '_netrc'].some(name => existsSync(join(homedir(), name)))) {
    console.error('Remove alternate netrc credentials before running the identity check.');
    process.exitCode = 3;
  } else {
    const result = await checkIdentity(args[0], {
      repository: process.env.PEANUT_GALLERY_PUSH_REPOSITORY,
      owner: process.env.PEANUT_GALLERY_OWNER_LOGIN,
    }, (program, argv, input) => {
      const { status, stdout } = spawnSync(program, argv, { input, encoding: 'utf8', timeout: 20_000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'false', SSH_ASKPASS: 'false',
          GCM_INTERACTIVE: 'never', GH_PROMPT_DISABLED: '1' }, stdio: ['pipe', 'pipe', 'ignore'] });
      return { status, stdout: stdout ?? '' };
    }, async (username, password) => {
      const response = await fetch('https://api.github.com/user', {
        headers: { Authorization: 'Basic ' + Buffer.from(username + ':' + password).toString('base64'),
          'User-Agent': 'peanut-gallery-identity-check' }, redirect: 'error', signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error('Authentication failed');
      const data = await response.json();
      if (typeof data.login !== 'string') throw new Error('Missing login');
      return data.login;
    });
    console.log(result.message);
    process.exitCode = result.code;
  }
}
