import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CENTRAL_REPO,
  createStudentRepo,
  INSTRUCTOR_TOKEN,
  STUDENT_TOKEN,
} from './action-run/harness.js';
import { repositoryOfUrl } from '../src/target.js';

// A whole run of a workflow in the instructor's own repository, on a student's
// repository named by target_repository. Everything must land where a run in the
// student's repository puts it (see action-run.test.js), and nothing may reach
// the repository the workflow runs in.

const STUDENT_REPO = 'my-school/cs-principles-lab-3-jsmith';
const INSTRUCTOR_REPO = 'my-school/cs-principles-lab-3-grillmycode-instructor';
const STUDENT = 'jsmith';
const INSTRUCTOR = 'mrivera';

const TOTAL = `export function total(scores) {
  return scores.reduce((sum, score) => sum + score, 0);
}
`;

vi.setConfig({ testTimeout: 30_000 });

let student;
/** The student's first commit of their own, on main. */
let work;

beforeEach(async () => {
  student = await createStudentRepo({ repository: STUDENT_REPO, collaborators: [STUDENT] });
  work = student.commit('Add scores', { 'src/score.js': TOTAL });
});

afterEach(() => student.remove());

const runCentrally = (options = {}) => student.runCentrally({ actor: INSTRUCTOR, ...options });

/** The requests that change something, less the AI call. */
function writes(result) {
  return result.requests.filter((r) => r.method !== 'GET' && !r.path.startsWith('/openrouter/'));
}

const aiCalls = (result) => result.requests.filter((r) => r.path.startsWith('/openrouter/'));

const instructorFiles = () => [...(student.stored(INSTRUCTOR_REPO)?.files.keys() ?? [])];

function submissionLog() {
  return student.stored(INSTRUCTOR_REPO).files.get('jsmith/phase1/submissions.md');
}

/** The commit an assessment issue says it assessed. */
function headShaOf(issue) {
  return JSON.parse(issue.body.match(/<!-- gmc:questions (.*) -->/)[1]).headSha;
}

describe('a run on a named repository', () => {
  it("assesses the target's default branch and files it as a run there would", async () => {
    const result = await runCentrally({ inputs: { label_repos: 'true' } });

    expect(result.exitCode, result.problems).toBe(0);
    const { issues, assets, topics } = student.stored(STUDENT_REPO);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      title: 'GrillMyCode Questions (main)',
      labels: ['assessment'],
      assignees: [STUDENT],
    });
    expect(headShaOf(issues[0])).toBe(work);
    expect(issues[0].body).not.toContain(CENTRAL_REPO);
    expect(assets.map((a) => a.name)).toEqual(['grill-my-code-cs-principles-lab-3-jsmith.pdf']);
    expect(instructorFiles()).toContain('jsmith/questions.md');
    expect(topics).toContain('grillmycode');
    expect(result.outputs.issue_url).toBe(`https://github.com/${STUDENT_REPO}/issues/1`);
  });

  it('never touches the repository the workflow runs in', async () => {
    const result = await runCentrally({ inputs: { label_repos: 'true' } });

    expect(result.requests.filter((r) => r.repo === CENTRAL_REPO)).toEqual([]);
    expect(new Set(writes(result).map((r) => r.token))).toEqual(new Set([INSTRUCTOR_TOKEN]));
  });

  it('updates the issue a run in the student repository made', async () => {
    await student.pushBranch('main', { actor: STUDENT });
    const second = student.commit('Use it', { 'src/app.js': 'export const b = 2;\n' });
    const result = await runCentrally();

    expect(result.exitCode, result.problems).toBe(0);
    const { issues, assets } = student.stored(STUDENT_REPO);
    expect(issues).toHaveLength(1);
    expect(headShaOf(issues[0])).toBe(second);
    expect(assets).toHaveLength(1);
  });

  it('assesses the branch target_ref names', async () => {
    student.git('checkout', '-q', '-b', 'feature/login');
    const onBranch = student.commit('Try a login', { 'src/login.js': 'export const c = 3;\n' });
    student.git('checkout', '-q', 'main');
    const result = await runCentrally({ ref: 'feature/login' });

    expect(result.exitCode, result.problems).toBe(0);
    const [issue] = student.stored(STUDENT_REPO).issues;
    expect(issue.title).toBe('GrillMyCode Questions (feature/login)');
    expect(headShaOf(issue)).toBe(onBranch);
  });

  it('names the target, and links to it, in the run summary', async () => {
    const result = await runCentrally();

    expect(result.summary).toContain('generated — cs-principles-lab-3-jsmith');
    expect(result.summary).toContain(`[${STUDENT_REPO}](https://github.com/${STUDENT_REPO})`);
  });

  it('names the target when there is nothing to assess', async () => {
    const result = await runCentrally({ inputs: { additional_exclude_patterns: 'src/**' } });

    expect(result.exitCode, result.problems).toBe(0);
    expect(result.summary).toContain('generated — cs-principles-lab-3-jsmith');
    expect(result.summary).toContain(`[${STUDENT_REPO}](https://github.com/${STUDENT_REPO})`);
  });

  it('uses the name GitHub gives the repository, however it was typed', async () => {
    const result = await runCentrally({
      inputs: { target_repository: 'My-School/CS-Principles-Lab-3-JSmith' },
    });

    expect(result.exitCode, result.problems).toBe(0);
    expect(student.stored(STUDENT_REPO).assets[0].name).toBe(
      'grill-my-code-cs-principles-lab-3-jsmith.pdf',
    );
    expect(instructorFiles()).toContain('jsmith/questions.md');
  });

  it('files a tag range under the default branch of the target', async () => {
    student.git('tag', 'phase1');
    const later = student.commit('Use it', {
      'src/score.js': TOTAL.replaceAll('scores', 'marks'),
    });
    student.git('tag', 'phase2');
    const result = await runCentrally({ inputs: { tag_range: 'phase1..phase2' } });

    expect(result.exitCode, result.problems).toBe(0);
    const [issue] = student.stored(STUDENT_REPO).issues;
    expect(issue.title).toBe('GrillMyCode Questions (main)');
    expect(headShaOf(issue)).toBe(later);
  });
});

describe('a run on a submission tag', () => {
  const inputs = { submission_tags: 'phase1, phase2' };

  it('files the tag under its own group and counts the first run', async () => {
    student.git('tag', '-a', 'phase1', '-m', 'Phase 1');
    const result = await runCentrally({ ref: 'phase1', inputs });

    expect(result.exitCode, result.problems).toBe(0);
    const [issue] = student.stored(STUDENT_REPO).issues;
    expect(issue.title).toBe('GrillMyCode Questions (tag: phase1)');
    expect(headShaOf(issue)).toBe(work);
    expect(submissionLog()).toMatch(
      /\| 1 \| .* \| central run \| @mrivera \| `phase1` \| .* yes \|/,
    );
    expect(submissionLog()).toContain('A central run is counted unless');
  });

  it('counts a run again only once the tag has moved', async () => {
    student.git('tag', 'phase1');
    await runCentrally({ ref: 'phase1', inputs });
    await runCentrally({ ref: 'phase1', inputs });
    expect(submissionLog()).toContain('**1** counted as a student submission');
    expect(student.stored(INSTRUCTOR_REPO).files.get('jsmith/phase1/questions.md')).toContain(
      'central run by @mrivera on a commit already submitted',
    );

    student.commit('Fix it', { 'src/app.js': 'export const b = 2;\n' });
    student.git('tag', '-f', 'phase1');
    const result = await runCentrally({ ref: 'phase1', inputs });
    expect(submissionLog()).toContain('**2** counted as a student submission');
    expect(result.summary).toContain('2nd submission under this tag');
  });

  it('does not count a commit the student already submitted by pushing the tag', async () => {
    student.git('tag', 'phase1');
    await student.pushTag('phase1', { actor: STUDENT, inputs });
    await runCentrally({ ref: 'phase1', inputs });

    expect(submissionLog()).toMatch(/\| 2 \| .* \| central run \| .* no \|/);
  });

  it.each([
    ['submission_tags is not set', '', 'but submission_tags is not set'],
    ['the tag is not in it', 'phase2', 'check the name given as target_ref'],
  ])('fails before the AI is called when %s', async (_why, tags, message) => {
    student.git('tag', 'phase1');
    const result = await runCentrally({ ref: 'phase1', inputs: { submission_tags: tags } });

    expect(result.exitCode).toBe(1);
    expect(result.log).toContain(message);
    expect(aiCalls(result)).toEqual([]);
    expect(writes(result)).toEqual([]);
  });

  it('takes a branch over a tag of the same name, and refs/tags/ for the tag', async () => {
    student.git('tag', 'phase1');
    student.git('checkout', '-q', '-b', 'phase1');
    const onBranch = student.commit('More', { 'src/app.js': 'export const b = 2;\n' });
    student.git('checkout', '-q', 'main');

    await runCentrally({ ref: 'phase1', checkout: { ref: 'refs/heads/phase1' }, inputs });
    await runCentrally({ ref: 'refs/tags/phase1', inputs });
    const { issues } = student.stored(STUDENT_REPO);
    expect(issues.map((i) => [i.title, headShaOf(i)])).toEqual([
      ['GrillMyCode Questions (phase1)', onBranch],
      ['GrillMyCode Questions (tag: phase1)', work],
    ]);
  });
});

describe('the checks before any work', () => {
  /** Runs, and expects a failure with nothing written and nothing paid for. */
  async function expectStopped(options, message) {
    const result = await runCentrally(options);
    expect(result.exitCode).toBe(1);
    expect(result.log).toContain(message);
    expect(result.summary).toContain('run failed — cs-principles-lab-3-jsmith');
    expect(aiCalls(result)).toEqual([]);
    expect(writes(result)).toEqual([]);
  }

  it('stops when the token cannot see the repository', async () => {
    student.stored(STUDENT_REPO).hiddenFrom = [STUDENT_TOKEN];
    await expectStopped(
      { inputs: { github_token: STUDENT_TOKEN } },
      'the built-in GITHUB_TOKEN reaches only the repository the workflow runs in',
    );
  });

  it('stops when the token can read the repository but not write to it', async () => {
    student.stored(STUDENT_REPO).readOnlyFor = [STUDENT_TOKEN];
    await expectStopped({ inputs: { github_token: STUDENT_TOKEN } }, 'but not write to it');
  });

  it('stops when the repository is archived', async () => {
    student.stored(STUDENT_REPO).archived = true;
    await expectStopped({}, 'is archived');
  });

  it('previews a repository it cannot write to', async () => {
    Object.assign(student.stored(STUDENT_REPO), {
      archived: true,
      readOnlyFor: [INSTRUCTOR_TOKEN],
    });
    const result = await runCentrally({ inputs: { preview_only: 'true' } });

    expect(result.exitCode, result.problems).toBe(0);
    expect(result.summary).toContain('no questions generated — cs-principles-lab-3-jsmith');
    expect(writes(result)).toEqual([]);
  });

  it('stops when the repository has another owner', async () => {
    await expectStopped({ from: 'other-school/grillmycode-runs' }, 'does not belong to');
  });

  it('stops when the repository is the one the workflow runs in', async () => {
    await expectStopped({ from: STUDENT_REPO }, 'the repository this workflow runs in');
  });

  it("stops when the checkout is another student's repository", async () => {
    await expectStopped(
      { checkout: { origin: 'https://github.com/my-school/cs-principles-lab-3-akim' } },
      'but the checkout in the workspace is of "my-school/cs-principles-lab-3-akim"',
    );
  });

  it('stops when the checkout is at another commit than target_ref', async () => {
    student.git('branch', 'draft');
    student.commit('More', { 'src/app.js': 'export const b = 2;\n' });
    await expectStopped(
      { ref: 'draft', checkout: { ref: 'refs/heads/main' } },
      'but target_ref "draft" is at',
    );
    await expectStopped(
      { checkout: { ref: 'refs/heads/draft' } },
      'but the default branch (main) is',
    );
  });

  it('stops when target_ref is no branch or tag', async () => {
    await expectStopped(
      { ref: 'phase9', checkout: { ref: 'refs/heads/main' } },
      'target_ref "phase9" is not a branch or tag in the checkout',
    );
  });
});

describe('repositoryOfUrl', () => {
  it.each([
    'https://github.com/my-school/Lab-3-jsmith',
    'https://github.com/my-school/lab-3-jsmith.git',
    'https://token@github.com/my-school/lab-3-jsmith/',
    'git@github.com:my-school/lab-3-jsmith.git',
    'ssh://git@github.com/my-school/lab-3-jsmith.git',
  ])('reads %s', (url) => {
    expect(repositoryOfUrl(url)).toBe('my-school/lab-3-jsmith');
  });

  it('gives nothing for a URL with no repository in it', () => {
    expect(repositoryOfUrl('lab-3')).toBe('');
  });
});
