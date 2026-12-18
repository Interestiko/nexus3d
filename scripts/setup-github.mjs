// One-time GitHub setup for this repository.
// Usage: npm run github:setup -- "<Name>" "<E-Mail>" "<GitHub-URL or owner/repo>"
// Sets the local Git identity, renames the branch to main, commits all non-ignored files,
// creates an annotated tag for the current package version, adds the origin remote, checks
// that the remote repository is empty, installs the auto-push post-commit hook, and pushes
// main and the tag.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const VERSION = String(pkg.version);
const TAG = `v${VERSION}`;
const RETRY = `git push -u origin main && git push origin ${TAG}`;

function fail(message) {
  console.error(`github:setup: ${message}`);
  process.exit(1);
}

function git(args, options = {}) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', ...options });
  if (result.error) throw result.error;
  return result;
}

function gitOk(args) {
  return git(args, { stdio: 'pipe' }).status === 0;
}

function runGit(args) {
  const result = git(args, { stdio: 'inherit' });
  if (result.status !== 0) {
    fail(`git ${args.join(' ')} failed (exit ${String(result.status)}).`);
  }
}

function normalizeRepoUrl(raw) {
  const value = raw.trim().replace(/\/+$/u, '');
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(value)) {
    const slug = value.endsWith('.git') ? value.slice(0, -4) : value;
    return `https://github.com/${slug}.git`;
  }
  if (value.startsWith('git@')) return value;
  if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(value)) {
    return value.endsWith('.git') ? value : `${value}.git`;
  }
  fail('Pass a repository URL such as https://github.com/owner/nexus3d.git or owner/nexus3d.');
}

const [rawName, rawEmail, rawRepo] = process.argv.slice(2);
const name = rawName?.trim() ?? '';
const email = rawEmail?.trim() ?? '';
const repoArg = rawRepo?.trim() ?? '';
if (name.length === 0 || email.length === 0 || repoArg.length === 0) {
  fail('Usage: npm run github:setup -- "<Name>" "<E-Mail>" "<GitHub-URL or owner/repo>"');
}
const repoUrl = normalizeRepoUrl(repoArg);

if (!gitOk(['rev-parse', '--is-inside-work-tree'])) {
  fail(`${ROOT} is not a Git working tree.`);
}

runGit(['config', 'user.name', name]);
runGit(['config', 'user.email', email]);

const branchResult = git(['symbolic-ref', '--quiet', '--short', 'HEAD']);
const currentBranch = branchResult.status === 0 ? branchResult.stdout.trim() : '';
if (currentBranch !== 'main') {
  const rename = git(['branch', '-M', 'main']);
  if (rename.status !== 0) {
    fail(`Could not switch the branch to main: ${rename.stderr.trim()}`);
  }
}

const existingRemote = git(['remote', 'get-url', 'origin']);
if (existingRemote.status === 0) {
  const currentUrl = existingRemote.stdout.trim();
  if (currentUrl !== repoUrl) {
    fail(
      `origin already points to ${currentUrl}. Use "git remote set-url origin ${repoUrl}" or pass the same URL.`,
    );
  }
} else {
  runGit(['remote', 'add', 'origin', repoUrl]);
}

// Remove our own hook before the first commit so it cannot try to push before sign-in.
const hookTemplate = join(ROOT, 'scripts', 'git-hooks', 'post-commit');
if (!existsSync(hookTemplate)) {
  fail(`Missing hook template: ${hookTemplate}`);
}
const hookPath = resolve(ROOT, git(['rev-parse', '--git-path', 'hooks/post-commit']).stdout.trim());
const hookText = readFileSync(hookTemplate, 'utf8').replace(/\r\n/g, '\n');
if (existsSync(hookPath)) {
  const installed = readFileSync(hookPath, 'utf8').replace(/\r\n/g, '\n');
  const isOurs =
    installed === hookText ||
    installed.includes('Installed as .git/hooks/post-commit by scripts/setup-github.mjs');
  if (!isOurs) {
    fail(`Another post-commit hook exists at ${hookPath}. Move it away, then run the setup again.`);
  }
  rmSync(hookPath, { force: true });
}

runGit(['add', '-A']);
const hasHead = gitOk(['rev-parse', '--verify', 'HEAD']);
const stagedResult = git(['diff', '--cached', '--quiet']);
if (stagedResult.status === 1) {
  runGit(['commit', '-m', `Nexus3D ${VERSION}`]);
} else if (!hasHead) {
  fail('Nothing to commit.');
} else if (stagedResult.status === 0) {
  console.log('github:setup: no file changes to commit.');
} else {
  fail(`Could not read the Git index: ${stagedResult.stderr.trim()}`);
}

if (!gitOk(['rev-parse', '--verify', '--quiet', `refs/tags/${TAG}`])) {
  runGit(['tag', '-a', TAG, '-m', `Nexus3D ${VERSION}`]);
}

mkdirSync(dirname(hookPath), { recursive: true });
writeFileSync(hookPath, hookText, 'utf8');
try {
  chmodSync(hookPath, 0o755);
} catch {
  // Windows ignores POSIX mode bits; Git for Windows still runs the hook through sh.
}

const remoteHeads = git(['ls-remote', '--heads', 'origin'], {
  stdio: ['inherit', 'pipe', 'inherit'],
});
if (remoteHeads.status !== 0) {
  fail(
    `Could not read ${repoUrl}. Check the URL, your network, and GitHub sign-in. The commit and tag are saved locally; retry with: ${RETRY}`,
  );
}
if (remoteHeads.stdout.trim().length > 0) {
  fail(
    `The remote repository already has branches. Create an EMPTY GitHub repository (no README, license, or .gitignore) and run the setup again, or push manually with: ${RETRY}`,
  );
}

console.log(`github:setup: pushing main and ${TAG} to ${repoUrl}`);
const push = git(['push', '-u', 'origin', 'main', TAG], { stdio: 'inherit' });
if (push.status !== 0) {
  fail(`Push failed. The commit and tag are saved locally. Fix the cause, then run: ${RETRY}`);
}
console.log(
  'github:setup: done. Every later commit on main is pushed automatically by the post-commit hook.',
);
