/**
 * Runs the action as GitHub does, for tests of a whole run.
 *
 * src/main.js runs an assessment on import and reads the repository, ref and
 * event from its environment, so each run is a process of its own: the real
 * main.js, in a real clone of a student repository, with the inputs and their
 * defaults taken from action.yml. Only the network and the PDF's browser are
 * replaced (see preload.js and fake-github.js).
 */

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parse } from 'yaml';
import { startFakeGitHub } from './fake-github.js';

const ROOT = join(import.meta.dirname, '..', '..');
const ZERO_SHA = '0'.repeat(40);

export const STUDENT_TOKEN = 'test-student-token';
export const INSTRUCTOR_TOKEN = 'test-instructor-token';

/** The repository the instructor keeps central workflows in. */
export const CENTRAL_REPO = 'my-school/grillmycode-runs';

/** Git without the settings of whoever runs the tests. */
const GIT_ENV = {
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'J Smith',
  GIT_AUTHOR_EMAIL: 'jsmith@example.com',
  GIT_COMMITTER_NAME: 'J Smith',
  GIT_COMMITTER_EMAIL: 'jsmith@example.com',
};

function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf-8', env: GIT_ENV });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
}

/** action.yml's inputs as the runner passes them: every one, at its default. */
function defaultInputs() {
  const { inputs } = parse(readFileSync(join(ROOT, 'action.yml'), 'utf-8'));
  return Object.fromEntries(
    Object.entries(inputs).map(([name, { default: value }]) => [name, String(value ?? '')]),
  );
}

/** A file the runner has an action write `name<<delimiter` blocks to. */
function readOutputs(path) {
  const outputs = {};
  const text = readFileSync(path, 'utf-8');
  for (const [, name, , value] of text.matchAll(/^(.+?)<<(.+)\n([\s\S]*?)\n\2$/gm)) {
    outputs[name] = value;
  }
  return outputs;
}

/**
 * A student repository holding one starter commit on `main`, and a fake GitHub
 * that knows it.
 *
 * @param {object} options
 * @param {string} options.repository - `owner/name`.
 * @param {string[]} options.collaborators - The first is the student.
 */
export async function createStudentRepo({ repository, collaborators }) {
  const dir = mkdtempSync(join(tmpdir(), 'gmc-action-run-'));
  const remote = join(dir, 'remote');
  mkdirSync(remote);
  git(remote, 'init', '-q', '-b', 'main');
  const github = await startFakeGitHub({ repositories: [repository], collaborators });
  let runs = 0;

  /** Commits files to the branch checked out in the remote, and gives the SHA. */
  function commit(message, files) {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(remote, path)), { recursive: true });
      writeFileSync(join(remote, path), content);
    }
    git(remote, 'add', '.');
    git(remote, 'commit', '-q', '-m', message);
    return git(remote, 'rev-parse', 'HEAD');
  }

  /**
   * One run of the action. `ref` is the full ref that started it.
   *
   * @param {object} run
   * @param {string} run.event
   * @param {string} run.ref
   * @param {string} run.sha - GITHUB_SHA, and the commit checked out.
   * @param {string} run.actor
   * @param {object} [run.payload]
   * @param {Record<string, string>} [run.inputs]
   * @param {{ repository: string, checkout: string, origin: string }} [run.central] - For a run
   *   from another repository: its name, the commit its workflow checks out of
   *   the student's, and the URL that checkout came from.
   */
  async function run({ event, ref, sha, actor, payload = {}, inputs = {}, central }) {
    runs += 1;
    const workspace = join(dir, `workspace-${runs}`);
    const runner = join(dir, `runner-${runs}`);
    mkdirSync(runner);
    // As actions/checkout leaves it with fetch-depth: 0: every branch as a
    // remote-tracking ref, every tag, and the run's commit checked out.
    git(dir, 'clone', '-q', remote, workspace);
    git(workspace, 'checkout', '-q', '--detach', central?.checkout ?? sha);
    if (central) git(workspace, 'remote', 'set-url', 'origin', central.origin);

    const paths = {
      GITHUB_EVENT_PATH: join(runner, 'event.json'),
      GITHUB_OUTPUT: join(runner, 'output'),
      GITHUB_STEP_SUMMARY: join(runner, 'summary.md'),
    };
    writeFileSync(
      paths.GITHUB_EVENT_PATH,
      JSON.stringify({ ref, repository: { default_branch: 'main' }, ...payload }),
    );
    writeFileSync(paths.GITHUB_OUTPUT, '');
    writeFileSync(paths.GITHUB_STEP_SUMMARY, '');

    const given = {
      ...defaultInputs(),
      github_token: STUDENT_TOKEN,
      instructor_repo_token: INSTRUCTOR_TOKEN,
      api_key: 'test-api-key',
      num_questions: '1',
      ai_retry_max_attempts: '1',
      // Stripping needs a program only the action's image has.
      keep_comments: 'true',
      ...inputs,
    };
    const child = spawn(
      process.execPath,
      ['--import', join(import.meta.dirname, 'preload.js'), join(ROOT, 'src', 'main.js')],
      {
        cwd: workspace,
        env: {
          PATH: process.env.PATH,
          HOME: runner,
          GMC_TEST_SERVER: github.origin,
          GITHUB_API_URL: github.origin,
          GITHUB_REPOSITORY: central?.repository ?? repository,
          GITHUB_EVENT_NAME: event,
          GITHUB_REF: ref,
          GITHUB_SHA: sha,
          GITHUB_ACTOR: actor,
          GITHUB_TRIGGERING_ACTOR: actor,
          GITHUB_WORKSPACE: workspace,
          ...paths,
          ...Object.fromEntries(
            Object.entries(given).map(([name, value]) => [`INPUT_${name.toUpperCase()}`, value]),
          ),
        },
      },
    );
    let log = '';
    child.stdout.on('data', (data) => (log += data));
    child.stderr.on('data', (data) => (log += data));
    const exitCode = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', resolve);
    });

    if (github.unexpected.length > 0) {
      throw new Error(`fake-github.js has no route for ${github.unexpected.join(', ')}\n${log}`);
    }
    return {
      exitCode,
      log,
      /** The warnings and errors alone: the full log runs to hundreds of lines. */
      problems: log
        .split('\n')
        .filter((line) => /^::(error|warning)|Error:|^ {4}at /.test(line))
        .join('\n'),
      requests: github.takeRequests(),
      outputs: readOutputs(paths.GITHUB_OUTPUT),
      summary: readFileSync(paths.GITHUB_STEP_SUMMARY, 'utf-8'),
    };
  }

  commit('Starter code', { 'README.md': '# Lab 3\n', 'src/starter.js': 'export const a = 1;\n' });

  return {
    commit,
    git: (...args) => git(remote, ...args),
    /** What GitHub holds for a repository after the runs so far. */
    stored: github.repo,

    /** A push to a branch. */
    pushBranch(branch, { actor, inputs } = /** @type {any} */ ({})) {
      const sha = git(remote, 'rev-parse', `refs/heads/${branch}`);
      const before = git(remote, 'rev-parse', `${sha}~1`);
      const payload = { before, after: sha };
      return run({ event: 'push', ref: `refs/heads/${branch}`, sha, actor, payload, inputs });
    },

    /** A push of a tag. `before` is the tag's old target when the push moved it. */
    pushTag(tag, { actor, inputs, before = ZERO_SHA } = /** @type {any} */ ({})) {
      const payload = { before, after: git(remote, 'rev-parse', `refs/tags/${tag}`) };
      const sha = git(remote, 'rev-parse', `refs/tags/${tag}^{commit}`);
      return run({ event: 'push', ref: `refs/tags/${tag}`, sha, actor, payload, inputs });
    },

    /** The push event GitHub sends when a tag is deleted. */
    deleteTag(tag, { actor, inputs } = /** @type {any} */ ({})) {
      const payload = { before: ZERO_SHA, after: ZERO_SHA, deleted: true };
      const sha = git(remote, 'rev-parse', 'refs/heads/main');
      return run({ event: 'push', ref: `refs/tags/${tag}`, sha, actor, payload, inputs });
    },

    /** Run workflow, with a full ref chosen in "Use workflow from". */
    dispatch(ref, { actor, inputs } = /** @type {any} */ ({})) {
      const sha = git(remote, 'rev-parse', `${ref}^{commit}`);
      return run({ event: 'workflow_dispatch', ref, sha, actor, inputs });
    },

    /**
     * Run workflow in the instructor's own repository, naming this one. The
     * event describes that repository: its branch, its commit, which the
     * checkout does not hold, and its default branch. `checkout` is what its
     * actions/checkout step was given, when that is not the target itself.
     */
    runCentrally(
      {
        actor,
        ref = '',
        inputs = {},
        from = CENTRAL_REPO,
        checkout = {},
      } = /** @type {any} */ ({}),
    ) {
      const checkedOut = checkout.ref ?? (ref || 'refs/heads/main');
      return run({
        event: 'workflow_dispatch',
        ref: 'refs/heads/trunk',
        sha: 'c'.repeat(40),
        actor,
        payload: { repository: { default_branch: 'trunk' } },
        inputs: {
          target_repository: repository,
          target_ref: ref,
          github_token: INSTRUCTOR_TOKEN,
          ...inputs,
        },
        central: {
          repository: from,
          checkout: git(remote, 'rev-parse', `${checkedOut}^{commit}`),
          origin: checkout.origin ?? `https://github.com/${repository}`,
        },
      });
    },

    async remove() {
      await github.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
