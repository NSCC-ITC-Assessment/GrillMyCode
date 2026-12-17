import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStudentRepo, INSTRUCTOR_TOKEN, STUDENT_TOKEN } from './action-run/harness.js';

// What a workflow in a student's own repository does, from start to finish:
// which commit it assesses, which repository each thing is written to, with
// which token, and what it is filed under. Workflows on @v0 pick up every
// release, so a change made for something else, such as assessing another
// repository, must leave every test here passing as it is.

const STUDENT_REPO = 'my-school/cs-principles-lab-3-jsmith';
const INSTRUCTOR_REPO = 'my-school/cs-principles-lab-3-grillmycode-instructor';
const STUDENT = 'jsmith';
const INSTRUCTOR = 'mrivera';

const TOTAL = `export function total(scores) {
  return scores.reduce((sum, score) => sum + score, 0);
}
`;

// Each run is a process of its own, and a test may make several.
vi.setConfig({ testTimeout: 30_000 });

let student;
/** The student's first commit of their own, on main. */
let work;

beforeEach(async () => {
  student = await createStudentRepo({ repository: STUDENT_REPO, collaborators: [STUDENT] });
  work = student.commit('Add scores', { 'src/score.js': TOTAL });
});

afterEach(() => student.remove());

/** The requests that change something, less the AI call. */
function writes(result) {
  return result.requests.filter((r) => r.method !== 'GET' && !r.path.startsWith('/openrouter/'));
}

/** The files a run wrote to the instructor repository, less the two it keeps in step. */
function assessmentFiles() {
  return [...(student.stored(INSTRUCTOR_REPO)?.files.keys() ?? [])]
    .filter((path) => path !== 'README.md' && !path.startsWith('.github/'))
    .sort();
}

function submissionLog(folder) {
  return student.stored(INSTRUCTOR_REPO).files.get(`${folder}/submissions.md`);
}

/** The commit an assessment issue says it assessed. */
function headShaOf(issue) {
  return JSON.parse(issue.body.match(/<!-- gmc:questions (.*) -->/)[1]).headSha;
}

describe('a push to the default branch', () => {
  it('assesses the pushed commit and files it under the branch', async () => {
    const result = await student.pushBranch('main', { actor: STUDENT });

    expect(result.exitCode, result.problems).toBe(0);
    const { issues, assets } = student.stored(STUDENT_REPO);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      title: 'GrillMyCode Questions (main)',
      labels: ['assessment'],
      assignees: [STUDENT],
    });
    expect(headShaOf(issues[0])).toBe(work);
    expect(issues[0].body).toContain('src/score.js');
    expect(issues[0].body).not.toContain('src/starter.js');
    expect(assets.map((a) => a.name)).toEqual(['grill-my-code-cs-principles-lab-3-jsmith.pdf']);
    expect(assessmentFiles()).toEqual([
      'jsmith/data/questions.json',
      'jsmith/data/raw-ai-output.md',
      'jsmith/questions.md',
    ]);
    expect(result.outputs).toMatchObject({
      issue_url: `https://github.com/${STUDENT_REPO}/issues/1`,
      issue_number: '1',
      pdf_url: assets[0].browser_download_url,
    });
    expect(result.summary).toContain('assessment questions generated');
  });

  it('writes each thing to the right repository with the right token', async () => {
    const result = await student.pushBranch('main', { actor: STUDENT });

    const byToken = (token) =>
      writes(result)
        .filter((r) => r.token === token)
        .map((r) => `${r.method} ${r.path === '/graphql' ? `/graphql ${r.repo}` : r.path}`);
    expect(byToken(STUDENT_TOKEN)).toEqual([
      `POST /repos/${STUDENT_REPO}/releases`,
      `POST /repos/${STUDENT_REPO}/upload`,
      `POST /repos/${STUDENT_REPO}/issues`,
      `POST /graphql ${STUDENT_REPO}`,
    ]);
    expect(byToken(INSTRUCTOR_TOKEN)).toEqual([
      'POST /orgs/my-school/repos',
      `PUT /repos/${INSTRUCTOR_REPO}/contents/.github%2Fworkflows%2Fgenerate-lms-quiz.yml`,
      `PUT /repos/${INSTRUCTOR_REPO}/contents/README.md`,
      `PUT /repos/${INSTRUCTOR_REPO}/contents/jsmith%2Fdata%2Fraw-ai-output.md`,
      `PUT /repos/${INSTRUCTOR_REPO}/contents/jsmith%2Fquestions.md`,
      `PUT /repos/${INSTRUCTOR_REPO}/contents/jsmith%2Fdata%2Fquestions.json`,
    ]);
    expect(writes(result)).toHaveLength(10);
  });

  it('labels the student repository, with the instructor token, when asked to', async () => {
    const result = await student.pushBranch('main', {
      actor: STUDENT,
      inputs: { label_repos: 'true' },
    });

    const labels = writes(result).filter((r) =>
      /^(PUT .*\/topics|PATCH )/.test(`${r.method} ${r.path}`),
    );
    expect(labels.map((r) => [r.method, r.path, r.token])).toEqual([
      ['PUT', `/repos/${STUDENT_REPO}/topics`, INSTRUCTOR_TOKEN],
      ['PATCH', `/repos/${STUDENT_REPO}`, INSTRUCTOR_TOKEN],
    ]);
    expect(labels[0].body.names).toContain('grillmycode');
  });

  it('reads the languages and collaborators of the repository it runs in', async () => {
    const result = await student.pushBranch('main', { actor: STUDENT });

    const reads = result.requests.filter((r) => r.method === 'GET' && r.token === STUDENT_TOKEN);
    expect(reads.map((r) => r.path)).toEqual(
      expect.arrayContaining([
        `/repos/${STUDENT_REPO}/languages`,
        `/repos/${STUDENT_REPO}/collaborators`,
      ]),
    );
    expect(new Set(reads.map((r) => r.repo))).toEqual(new Set([STUDENT_REPO]));
  });

  it('updates the same issue and PDF on the next push', async () => {
    await student.pushBranch('main', { actor: STUDENT });
    const second = student.commit('Use it', { 'src/app.js': 'export const b = 2;\n' });
    const result = await student.pushBranch('main', { actor: STUDENT });

    expect(result.exitCode, result.problems).toBe(0);
    const { issues, assets } = student.stored(STUDENT_REPO);
    expect(issues).toHaveLength(1);
    expect(headShaOf(issues[0])).toBe(second);
    // Still every file since the starter commit, not only the last push's.
    expect(issues[0].body).toContain('src/score.js');
    expect(issues[0].body).toContain('src/app.js');
    expect(assets).toHaveLength(1);
  });

  it('keeps no submission record, whoever pushed', async () => {
    await student.pushBranch('main', { actor: INSTRUCTOR });

    expect(assessmentFiles()).not.toContain('jsmith/submissions.md');
    // Filed under the student all the same.
    expect(assessmentFiles()).toContain('jsmith/questions.md');
  });

  it('writes only to the student repository without an instructor token', async () => {
    const result = await student.pushBranch('main', {
      actor: STUDENT,
      inputs: { instructor_repo_token: '' },
    });

    expect(result.exitCode, result.problems).toBe(0);
    expect(new Set(writes(result).map((r) => r.repo))).toEqual(new Set([STUDENT_REPO]));
    expect(new Set(writes(result).map((r) => r.token))).toEqual(new Set([STUDENT_TOKEN]));
    expect(student.stored(INSTRUCTOR_REPO)).toBeUndefined();
  });

  it('files a question set apart from the default one', async () => {
    await student.pushBranch('main', { actor: STUDENT, inputs: { question_set: 'Checkpoint' } });

    const { issues, assets } = student.stored(STUDENT_REPO);
    expect(issues[0].title).toBe('GrillMyCode Questions: Checkpoint (main)');
    expect(assets[0].name).toBe('grill-my-code-cs-principles-lab-3-jsmith.set.checkpoint.pdf');
    expect(assessmentFiles()).toContain('jsmith/set.checkpoint/questions.md');
  });
});

describe('a manual run on a branch', () => {
  it('assesses the branch it was started from, not the default branch', async () => {
    student.git('checkout', '-q', '-b', 'feature/login');
    const onBranch = student.commit('Try a login', { 'src/login.js': 'export const c = 3;\n' });
    student.git('checkout', '-q', 'main');
    const result = await student.dispatch('refs/heads/feature/login', { actor: INSTRUCTOR });

    expect(result.exitCode, result.problems).toBe(0);
    const [issue] = student.stored(STUDENT_REPO).issues;
    expect(issue.title).toBe('GrillMyCode Questions (feature/login)');
    expect(issue.assignees).toEqual([STUDENT]);
    expect(headShaOf(issue)).toBe(onBranch);
    expect(issue.body).toContain('src/login.js');
  });

  it('reports the files and writes nothing under preview_only', async () => {
    const result = await student.dispatch('refs/heads/main', {
      actor: INSTRUCTOR,
      inputs: { preview_only: 'true' },
    });

    expect(result.exitCode, result.problems).toBe(0);
    expect(result.requests.filter((r) => r.method !== 'GET')).toEqual([]);
    expect(result.summary).toContain('file preview');
    expect(result.summary).toContain('src/score.js');
  });

  it('files a tag range under the default branch, whichever branch started it', async () => {
    student.git('tag', 'phase1');
    const later = student.commit('Use it', {
      'src/score.js': TOTAL.replaceAll('scores', 'marks'),
    });
    student.git('tag', 'phase2');
    student.git('branch', 'experiment');
    const result = await student.dispatch('refs/heads/experiment', {
      actor: INSTRUCTOR,
      inputs: { tag_range: 'phase1..phase2' },
    });

    expect(result.exitCode, result.problems).toBe(0);
    const [issue] = student.stored(STUDENT_REPO).issues;
    expect(issue.title).toBe('GrillMyCode Questions (main)');
    expect(headShaOf(issue)).toBe(later);
  });
});

describe('a submission tag', () => {
  const inputs = { submission_tags: 'phase1, phase2' };

  it('files a pushed tag under its own group and counts it', async () => {
    // Annotated, so the event names the tag object and not the commit.
    student.git('tag', '-a', 'phase1', '-m', 'Phase 1');
    const result = await student.pushTag('phase1', { actor: STUDENT, inputs });

    expect(result.exitCode, result.problems).toBe(0);
    const { issues, assets } = student.stored(STUDENT_REPO);
    expect(issues[0].title).toBe('GrillMyCode Questions (tag: phase1)');
    expect(headShaOf(issues[0])).toBe(work);
    expect(assets[0].name).toBe('grill-my-code-cs-principles-lab-3-jsmith-phase1.pdf');
    expect(assessmentFiles()).toEqual([
      'jsmith/phase1/data/questions.json',
      'jsmith/phase1/data/raw-ai-output.md',
      'jsmith/phase1/questions.md',
      'jsmith/phase1/submissions.md',
    ]);
    expect(submissionLog('jsmith/phase1')).toMatch(
      new RegExp(
        `\\| 1 \\| .* \\| tag push \\| @jsmith \\| \`phase1\` \\| \`${work.slice(0, 7)}\` \\| yes \\|`,
      ),
    );
  });

  it('counts a moved tag as a resubmission and keeps the questions it replaced', async () => {
    student.git('tag', 'phase1');
    await student.pushTag('phase1', { actor: STUDENT, inputs });
    student.commit('Fix it', { 'src/app.js': 'export const b = 2;\n' });
    student.git('tag', '-f', 'phase1');
    const result = await student.pushTag('phase1', { actor: STUDENT, inputs, before: work });

    expect(result.exitCode, result.problems).toBe(0);
    expect(student.stored(STUDENT_REPO).issues).toHaveLength(1);
    expect(submissionLog('jsmith/phase1')).toContain('**2** counted as a student submission');
    expect(assessmentFiles()).toContain('jsmith/phase1/history/1-questions.md');
    expect(result.summary).toContain('2nd submission under this tag');
  });

  it('notes a moved tag from the event when there is no instructor record', async () => {
    student.git('tag', 'phase1');
    const run = (before) =>
      student.pushTag('phase1', {
        actor: STUDENT,
        inputs: { ...inputs, instructor_repo_token: '' },
        before,
      });

    expect((await run('0'.repeat(40))).summary).not.toContain('resubmission');
    expect((await run(work)).summary).toContain('this run is a resubmission');
  });

  it.each([
    ['the instructor', INSTRUCTOR, 'no'],
    ['the student', STUDENT, 'yes'],
  ])('logs a manual run by %s, counted: %s', async (_who, actor, counted) => {
    student.git('tag', 'phase1');
    const result = await student.dispatch('refs/tags/phase1', { actor, inputs });

    expect(result.exitCode, result.problems).toBe(0);
    expect(student.stored(STUDENT_REPO).issues[0].title).toBe(
      'GrillMyCode Questions (tag: phase1)',
    );
    expect(submissionLog('jsmith/phase1')).toMatch(
      new RegExp(`\\| manual run \\| @${actor} \\| \`phase1\` \\| .* \\| ${counted} \\|`),
    );
  });

  it('does nothing when the tag is deleted', async () => {
    const result = await student.deleteTag('phase1', { actor: STUDENT, inputs });

    expect(result.exitCode, result.problems).toBe(0);
    expect(result.requests).toEqual([]);
  });

  it('fails without writing when the tag is not in submission_tags', async () => {
    student.git('tag', 'draft');
    const result = await student.pushTag('draft', { actor: STUDENT, inputs });

    expect(result.exitCode).toBe(1);
    expect(result.log).toContain('does not match any submission_tags pattern');
    expect(writes(result)).toEqual([]);
  });

  it('fails without writing when the tag is not on the default branch', async () => {
    student.git('checkout', '-q', '-b', 'experiment');
    student.commit('Try something', { 'src/try.js': 'export const d = 4;\n' });
    student.git('tag', 'phase1');
    const result = await student.pushTag('phase1', { actor: STUDENT, inputs });

    expect(result.exitCode).toBe(1);
    expect(result.log).toContain('is not on the default branch (main)');
    expect(writes(result)).toEqual([]);
  });
});

describe('a repository Classroom 50 did not name', () => {
  it('still gets its issue and PDF, and no instructor copy', async () => {
    const other = await createStudentRepo({
      repository: 'my-school/group-project',
      collaborators: [STUDENT],
    });
    try {
      other.commit('Add scores', { 'src/score.js': TOTAL });
      const result = await other.pushBranch('main', { actor: STUDENT });

      expect(result.exitCode, result.problems).toBe(0);
      const { issues, assets } = other.stored('my-school/group-project');
      expect(issues[0].assignees).toEqual([]);
      expect(assets).toHaveLength(1);
      expect(result.log).toContain('Instructor repository delivery skipped');
      expect(result.requests.some((r) => r.path.startsWith('/orgs/'))).toBe(false);
    } finally {
      await other.remove();
    }
  });
});
