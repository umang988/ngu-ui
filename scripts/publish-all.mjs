// Publishes ngu-dropdown, ngu-table and ngu-form to npm from this machine, in that order:
// ngu-table needs the new ngu-dropdown to be on npm. It runs the same checks as the Release
// workflow, which publishes one package from GitHub with provenance.
//
//   node scripts/publish-all.mjs            dry run: date the changelogs, lint, build, test, pack
//   node scripts/publish-all.mjs --publish  the same, then commit, publish, tag and push
//
// --publish needs `npm login` first, asks before it commits, and npm asks for your 2FA code.
// A version already on npm is skipped, so after a failed run, run it again with --publish.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGES = ['ngu-dropdown', 'ngu-table', 'ngu-form'];
const REPO = 'https://github.com/umang988/ngu-ui';
const NOTES = 'dist/release-notes';

const args = process.argv.slice(2);
const publish = args.includes('--publish');
if (args.some((arg) => arg !== '--publish')) {
  fail('Usage: node scripts/publish-all.mjs [--publish]');
}
process.chdir(ROOT);

// ── Preflight ──────────────────────────────────────────────────────────────────
step('Preflight');
if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') {
  fail('Release from main.');
}
run('git', ['fetch', '--quiet', 'origin', 'main']);
const behind = Number(git('rev-list', '--count', 'HEAD..origin/main'));
if (behind) {
  fail(`main is ${behind} commit(s) behind origin/main. Pull first.`);
}

const today = localDate();
const packages = PACKAGES.map((name) => {
  const { version } = JSON.parse(readFileSync(`projects/${name}/package.json`, 'utf8'));
  const tag = `${name}@${version}`;
  return {
    name,
    version,
    tag,
    onNpm: npmVersions(name).includes(version),
    tagged: git('tag', '--list', tag) !== '',
  };
});
const pending = packages.filter((p) => !p.onNpm);
for (const p of packages) {
  console.log(`  ${p.tag.padEnd(22)} ${p.onNpm ? 'already on npm' : 'to publish'}`);
}
for (const p of pending) {
  if (p.tagged) {
    fail(`The tag ${p.tag} exists but npm has no ${p.tag}. Delete the tag or bump the version.`);
  }
}
if (publish) {
  const who = spawnSync('npm', ['whoami'], { encoding: 'utf8' });
  if (who.status !== 0) {
    fail('npm has no login on this machine. Run `npm login`, then run this again.');
  }
  console.log(`  npm user: ${who.stdout.trim()}`);
}

// ── Checks: what the Release workflow runs before it publishes ────────────────
if (pending.length) {
  step(`Date the changelogs (${today})`);
  for (const p of pending) {
    dateChangelog(p);
  }

  step('Release checks');
  mkdirSync(NOTES, { recursive: true });
  for (const p of pending) {
    run('node', ['scripts/release-check.mjs', p.name, `${NOTES}/${p.name}.md`]);
  }

  step('Lint');
  run('npm', ['run', 'lint']);

  // All three every time: api:check reads every dist, and ngu-form and ngu-table build
  // against this ngu-dropdown. The changelogs are dated first, since they ship in dist.
  step('Build');
  run('npm', ['run', 'build:dropdown']);
  run('npm', ['run', 'build:form']);
  run('npm', ['run', 'build:table']);

  step('Test');
  for (const p of pending) {
    run('npx', ['ng', 'test', p.name, '--watch=false']);
    if (p.name === 'ngu-form') {
      run('npm', ['run', 'test:schematics']);
      run('node', ['scripts/size.mjs', '--build', '--check']);
    }
  }
  run('npm', ['run', 'api:check']);

  step('Pack');
  for (const p of pending) {
    run('npm', ['pack', '--dry-run'], { cwd: `dist/${p.name}` });
  }
}

if (!publish) {
  console.log(
    pending.length
      ? `\nDry run passed. The changelogs are dated ${today} and not committed.\n` +
          'Run `npm login` if you have not, then: node scripts/publish-all.mjs --publish'
      : '\nEvery version is already on npm. Run with --publish to tag and push what is left.',
  );
  process.exit(0);
}

// ── Commit ───────────────────────────────────────────────────────────────────
const changes = git('status', '--porcelain');
if (changes) {
  step('Commit');
  console.log(changes);
}
if (pending.length || changes) {
  const what = pending.length ? `publish ${pending.map((p) => p.tag).join(', ')}` : 'push';
  await confirm(`\n${changes ? 'Commit the files above and ' : ''}${what}? Type yes: `);
}
if (changes) {
  run('git', ['add', '--all']);
  run('git', ['commit', '--quiet', '--file', '-'], { input: commitMessage(pending) });
  console.log(`  ${git('log', '--oneline', '-1')}`);
}

// ── Publish, tagging each version as soon as npm has it ──────────────────────
for (const p of pending) {
  step(`Publish ${p.tag}`);
  const distTag = p.version.includes('-') ? 'next' : 'latest';
  run('npm', ['publish', '--access', 'public', '--tag', distTag], { cwd: `dist/${p.name}` });
  p.onNpm = true;
  run('git', ['tag', p.tag]);
  p.tagged = true;
}
// A version an earlier, interrupted run published but did not tag.
for (const p of packages) {
  if (p.onNpm && !p.tagged) {
    run('git', ['tag', p.tag]);
    p.tagged = true;
  }
}

// ── Push: after npm has the versions, so the docs sites never link to missing ones ───
step('Push');
run('git', ['push', 'origin', 'main']);
const tags = packages.filter((p) => p.tagged).map((p) => `refs/tags/${p.tag}`);
if (tags.length) {
  run('git', ['push', 'origin', ...tags]);
}

step('Done');
for (const p of packages) {
  console.log(`  ${p.tag}: https://www.npmjs.com/package/${p.name}/v/${p.version}`);
}
console.log('\nCreate a GitHub release for each tag, with its notes:');
for (const p of packages) {
  const notes = `${NOTES}/${p.name}.md`;
  const url = `${REPO}/releases/new?tag=${encodeURIComponent(p.tag)}&title=${encodeURIComponent(`${p.name} ${p.version}`)}`;
  console.log(`  ${url}${existsSync(notes) ? `\n    notes: ${notes}` : ''}`);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Replaces "(unreleased)", or an earlier day's date, in the version's heading with today. */
function dateChangelog({ name, version }) {
  const file = `projects/${name}/CHANGELOG.md`;
  const text = readFileSync(file, 'utf8');
  const heading = new RegExp(
    `^## ${version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\((?:unreleased|\\d{4}-\\d{2}-\\d{2})\\)`,
    'm',
  );
  if (!heading.test(text)) {
    fail(`${file} has no "## ${version} (unreleased): title" section.`);
  }
  writeFileSync(file, text.replace(heading, `## ${version} (${today})`));
  console.log(`  ${file}: ## ${version} (${today})`);
}

/** "ngu-dropdown 0.1.3, ngu-table 0.2.0" with each changelog title in the body. */
function commitMessage(released) {
  if (!released.length) {
    return 'Release prep';
  }
  const titles = released.map(({ name, version }) => {
    const changelog = readFileSync(`projects/${name}/CHANGELOG.md`, 'utf8');
    const title = new RegExp(`^## ${version.replace(/\./g, '\\.')} \\([^)]+\\):\\s*(.+)$`, 'm');
    return `${name} ${version}: ${title.exec(changelog)?.[1] ?? 'release'}`;
  });
  return `${released.map((p) => `${p.name} ${p.version}`).join(', ')}\n\n${titles.join('\n')}\n`;
}

async function confirm(question) {
  if (!process.stdin.isTTY) {
    fail('Run --publish in a terminal: it asks before it commits and publishes.');
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(question);
  rl.close();
  if (answer.trim().toLowerCase() !== 'yes') {
    fail('Stopped. Nothing was committed or published.');
  }
}

/** Versions on npm; none for a package that was never published. */
function npmVersions(name) {
  const result = spawnSync('npm', ['view', name, 'versions', '--json'], { encoding: 'utf8' });
  if (result.status !== 0) {
    if (result.stderr.includes('E404')) {
      return [];
    }
    fail(`npm view ${name} failed:\n${result.stderr}`);
  }
  const parsed = JSON.parse(result.stdout);
  return Array.isArray(parsed) ? parsed : [parsed];
}

function git(...gitArgs) {
  return execFileSync('git', gitArgs, { encoding: 'utf8' }).trim();
}

function run(command, commandArgs, { cwd, input } = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd,
    input,
    stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'],
  });
  if (result.status !== 0) {
    fail(
      `\`${[command, ...commandArgs].join(' ')}\` failed.` +
        (publish ? ' Fix it and run with --publish again: what npm already has is skipped.' : ''),
    );
  }
}

function step(title) {
  console.log(`\n── ${title}`);
}

function localDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}
