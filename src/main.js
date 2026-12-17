/**
 * Code Comprehension Question Generator — Main Script
 *
 * Orchestrates the full assessment pipeline:
 *   1. Read and validate GitHub Actions inputs
 *   2. Resolve the repository to assess, commit SHAs and the branch or submission
 *      tag, from the event context or target_repository
 *   3. Collect changed files, filter them, strip comments, and build the prompt
 *      (a preview_only run reports the files and stops here)
 *   4. Call the configured AI provider to generate comprehension questions
 *   5. Generate a PDF of the assessment and attach it to the gmc-assessments release
 *   6. Create or update a GitHub Issue with the assessment questions and PDF link
 *   7. Optionally write a full instructor copy (with answers) to a private instructor repo
 *   8. Label the student repository (topic + description) as assessed, unless turned off
 */

import * as core from '@actions/core';
import * as github from '@actions/github';
import {
  EMPTY_ASSESSMENT_FILE_LIST_LIMIT,
  SUMMARY_COLLISION_FILE_LIMIT,
  SUMMARY_FILE_LIST_LIMIT,
  SUMMARY_FILE_TABLE_LIMIT,
  GIT_EMPTY_TREE_SHA,
  GIT_SHA_SHORT_LENGTH,
  GITHUB_API_VERSION,
  INSTRUCTOR_REPO_SUFFIX,
  ISSUE_BODY_LIMIT,
  QUESTION_SET_MARK,
} from './constants.js';
import { readInputs } from './inputs.js';
import {
  assertOnDefaultBranch,
  resolveBranch,
  resolveSHAs,
  resolveSubmissionRunTag,
  resolveSubmissionTag,
  resolveTagName,
  resolveTagRangeBranch,
  tagRangeText,
  safeFilePart,
} from './context.js';
import { resolveRunContext } from './target.js';
import { resolveSubmissionIdentity } from './submission-identity.js';
import { getChangedFiles, getDiff, getDiffStat, getFirstCommit } from './git.js';
import { buildFileRules } from './file-selection.js';
import {
  collectFilesAt,
  collectRawFiles,
  stripCommentsFromFiles,
  buildAssessedCodeContent,
  buildCodeContent,
  buildNumberedCodeContent,
  findCodebaseContextFiles,
  readAssignmentContextFiles,
  selectCodebaseContext,
} from './files.js';
import { detectExcludePatterns, loadLanguageFiles } from './stack-detection.js';
import {
  buildPrompt,
  buildResponseFormat,
  maxStarterQuestions,
  PROMPT_TEMPLATE_HASH,
  spareQuestions,
} from './prompt/prompt.js';
import { callAI } from './ai.js';
import { formatReport, formatRawOutput, formatPrompt } from './report.js';
import { postIssue } from './delivery/issue.js';
import { applyRepoLabels } from './repo-labels.js';
import {
  assessmentFolder,
  deliverToInstructorRepo,
  readSubmissionHistory,
} from './delivery/instructor-repo.js';
import {
  TRIGGER_CENTRAL_RUN,
  TRIGGER_MANUAL_RUN,
  TRIGGER_TAG_PUSH,
  buildSubmissionEntry,
  ordinal,
  submissionNote,
  summariseSubmissions,
} from './submission-history.js';
import { generatePdf } from './delivery/pdf.js';
import { uploadPdfAsset } from './delivery/release-asset.js';
import {
  arrangeQuestions,
  carriesAnswer,
  describeDropped,
  findLeakedAnswers,
  findLineReferences,
  numberQuestions,
  parseQuestionsReply,
  renderQuestions,
  resolveSnippets,
} from './postprocess.js';

// ─── Run Summary ─────────────────────────────────────────────────────────────
//
// Renders the job summary — the markdown block shown on a run's landing page,
// beneath the job list. Before this, only the "nothing to assess" path wrote a
// summary, so a run that actually produced an assessment left the page blank.
//
// AUDIENCE: this page lives in the student's own repository and they can read
// every run, so the summary is written for both readers at once. It reports
// what was assessed, what was filtered out, and how the run was configured —
// all of which is either already visible to the student (the workflow file, the
// diff) or actively useful to them (why a file was not assessed).
//
// It must never carry assessment content. Question text, answer text and the
// generation prompt stay out of it unconditionally: include_answers already
// governs what reaches the student report, and a summary that rendered any of
// it would be a second channel around the redaction below. The same applies to
// the withheld-question guards — the student sees the count, because they
// already do in the issue, but the reason stays in the log and the instructor
// copy so a prompt-injection attempt gets no feedback signal.
//
// A run on a target_repository is the exception: its page is in the
// instructor's repository. It gets the same summary, with that repository named.

/** @import { PatternOrigin } from './file-selection.js' */
/** @import { Inputs } from './inputs.js' */

/**
 * A changed file an exclude pattern removed, with the pattern and where it
 * comes from.
 *
 * @typedef {{ filepath: string, pattern: string, origin?: PatternOrigin }} ExcludedFile
 */

/**
 * What a run has found so far, as createRunState starts it.
 *
 * @typedef {ReturnType<typeof createRunState>} RunState
 */

function createRunState() {
  return {
    // Set by reportEmptyAssessment, which writes its own summary. Suppresses
    // the final flush so the two do not both render.
    handled: false,

    repoSlug: '',
    // Set with target_repository: the run page is then in the instructor's
    // repository, so the summary names the one assessed.
    targeted: false,
    // Submission identity (see submission-identity.js). submitter is the student
    // login, or `group-<n>` for a team repo, in which case studentLogin is ''.
    assignmentName: '',
    submitter: '',
    studentLogin: '',
    identityError: '',
    branchName: '',
    // Set on a run started by a submission tag: the tag itself, the
    // submission_tags pattern it matched (which names its delivery group), and
    // the earlier tag the diff started from under tag_diff_base: previous-tag.
    tagName: '',
    tagPattern: '',
    previousTagName: '',
    // Tag runs with instructor delivery: how many times the student has
    // submitted under this tag, including this run when it counts. null when
    // the record was unavailable. tagMoved is the push payload's own signal
    // that an existing tag was re-pushed, used when there is no record.
    submissionCount: /** @type {number | null} */ (null),
    submissionCounted: true,
    tagMoved: false,
    baseSha: '',
    headSha: '',

    allFiles: /** @type {string[]} */ ([]),
    files: /** @type {string[]} */ ([]),
    fileStats: /** @type {ReturnType<typeof getDiffStat>} */ ([]),
    excludePatterns: /** @type {string[]} */ ([]),
    excludePatternOverrides: /** @type {string[]} */ ([]),
    // The stack behind the exclude patterns: whether stack_templates set it,
    // and the stack_templates entries that name it (see detectExcludePatterns).
    stack: { pinned: false, entries: /** @type {string[]} */ ([]) },
    // Changed files the exclude patterns removed, each with the first pattern
    // that matched it and where that pattern comes from (see detectStack):
    // [{ filepath, pattern, origin }].
    excludedFiles: /** @type {ExcludedFile[]} */ ([]),
    // Those of them that may be the student's own work all the same: source
    // files a pattern from the stack left out (see mayBeOwnWork).
    ownWorkFiles: /** @type {ExcludedFile[]} */ ([]),
    // Those of them an override matched without naming the protected pattern
    // that keeps them out: [{ filepath, guard }] (see createFileFilter).
    protectedFiles: /** @type {{ filepath: string, guard?: string }[]} */ ([]),
    // Changed files the patterns let through that have no text to assess, each
    // with why: [{ filepath, reason }] (see collectRawFiles).
    skippedFiles: /** @type {{ filepath: string, reason: string }[]} */ ([]),
    assignmentContextFiles: /** @type {string[]} */ ([]),
    // Assessed files that existed before the range, sent with the student's
    // lines marked (see buildAssessedCodeContent).
    markedFiles: /** @type {string[]} */ ([]),
    // Codebase context (starter_code: context or ask, previous_work: context):
    // the starter files and the files of earlier work sent, those of them that
    // began as starter code, those left out to stay within the size limit, and
    // the characters sent. codebaseContextChars stays null when nothing asks
    // for it.
    codebaseStarterFiles: /** @type {string[]} */ ([]),
    codebaseEarlierFiles: /** @type {string[]} */ ([]),
    codebaseEarlierFromStarter: /** @type {string[]} */ ([]),
    codebaseContextOmitted: /** @type {string[]} */ ([]),
    codebaseContextChars: /** @type {number | null} */ (null),

    diffChars: /** @type {number | null} */ (null),
    rawChars: /** @type {number | null} */ (null),
    strippedChars: /** @type {number | null} */ (null),

    questionsRequested: /** @type {number | null} */ (null),
    questionsGenerated: /** @type {number | null} */ (null),
    questionsWithheld: 0,
    // starter_code: ask — how many questions may be, and are, about starter
    // code alone.
    starterQuestionLimit: 0,
    starterQuestions: 0,

    issueUrl: '',
    issueNumber: /** @type {number | null} */ (null),
    pdfUrl: '',
    pdfError: '',
    instructorDelivery: 'skipped',
    instructorError: '',
    // label_repos outcome per surface — see src/repo-labels.js for the status
    // values. 'skipped' covers both label_repos: false and a missing PAT.
    repoLabelTopic: 'skipped',
    repoLabelDescription: 'skipped',
    repoLabelError: '',

    // A preview_only run that found nothing it would assess: why, with what
    // to check (see explainEmptyAssessment), or null.
    previewEmpty: /** @type {{ cause: string, detail: string, checks: string[] } | null} */ (null),

    inputs: /** @type {Inputs | null} */ (null),
    diagnostics: /** @type {string[]} */ ([]),
    failureMessage: '',
  };
}

const fmtNum = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : '—');

/** " — <repository>" after a summary's heading, on a run on a target. */
const headingTarget = (state) => (state.targeted ? ` — ${state.repoSlug.split('/')[1]}` : '');

const shortSha = (sha) => (sha ? sha.substring(0, GIT_SHA_SHORT_LENGTH) : '');

/**
 * Renders a git ref name as an inline code span. A backtick is legal in a ref
 * name and would close the span early, so it is swapped for a lookalike quote.
 */
const refCode = (name) => `\`${name.replace(/`/g, "'")}\``;

/**
 * Links a SHA to its commit page. The empty tree SHA (used as the base when
 * starter_code is none) has no commit page, so it is rendered plain.
 */
function commitLink(repoSlug, sha) {
  const short = shortSha(sha);
  if (!short) return '—';
  if (!repoSlug) return `\`${short}\``;
  return `[\`${short}\`](https://github.com/${repoSlug}/commit/${sha})`;
}

/** Links `owner/name` to its page. */
const repoLink = (repoSlug) => `[${repoSlug}](https://github.com/${repoSlug})`;

/**
 * Wraps content in a collapsed <details> block. The blank lines around the body
 * are required — without them GitHub renders the markdown inside as literal
 * text rather than as a table.
 */
function details(label, body) {
  return `<details>\n<summary>${label}</summary>\n\n${body}\n\n</details>\n`;
}

/** Renders rows as a markdown table, or returns '' when there are none. */
function table(headers, rows) {
  if (rows.length === 0) return '';
  const head = `| ${headers.join(' | ')} |`;
  const rule = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map((r) => `| ${r.join(' | ')} |`).join('\n');
  return `${head}\n${rule}\n${body}\n`;
}

/** "and N more" footer for any table clipped at SUMMARY_FILE_TABLE_LIMIT. */
function overflowNote(total, shown) {
  const remainder = total - shown;
  return remainder > 0 ? `\n_…and ${fmtNum(remainder)} more — full list in the run log._\n` : '';
}

/**
 * Renders a path or pattern as a code span that is safe inside a table cell:
 * an unescaped pipe would split the cell.
 */
const cellCode = (text) => refCode(text).replace(/\|/g, '\\|');

/**
 * Renders labelled lists of paths as collapsed <details> blocks for a table
 * cell. A newline would end the table row, so everything stays on one line and
 * paths are separated with <br>. At most SUMMARY_FILE_LIST_LIMIT paths are
 * listed across all groups, shared out smallest group first so a large group
 * (a committed node_modules) cannot crowd out a small one (the one README that
 * explains a missing file); the rest are counted.
 */
function fileListCell(groups) {
  return fileLists(groups)
    .map(
      ({ label, files, list }) =>
        `<details><summary>${label} (${fmtNum(files.length)})</summary>${list}</details>`,
    )
    .join('');
}

/**
 * The groups of fileListCell that have files, each with `list`: its paths as
 * they are written into a cell, clipped to the group's share of the limit.
 */
function fileLists(groups) {
  const nonEmpty = groups.filter((g) => g.files.length > 0);
  const quota = new Map();
  let budget = SUMMARY_FILE_LIST_LIMIT;
  [...nonEmpty]
    .sort((a, b) => a.files.length - b.files.length)
    .forEach((g, idx, sorted) => {
      const share = Math.min(g.files.length, Math.floor(budget / (sorted.length - idx)));
      quota.set(g, share);
      budget -= share;
    });

  return nonEmpty.map((g) => {
    const shown = g.files.slice(0, quota.get(g));
    const remainder = g.files.length - shown.length;
    const lines = shown.map(cellCode);
    if (remainder > 0) {
      lines.push(`_…and ${fmtNum(remainder)} more — full list in the run log_`);
    }
    return { ...g, list: lines.join('<br>') };
  });
}

/**
 * The context files whose starter code may be asked about under
 * starter_code: ask: the unchanged starter files, then the files of earlier
 * work that began as starter code, whose unchanged starter lines may be.
 *
 * @param {RunState} state
 */
function starterCandidates(state) {
  if (!state.inputs || !asksAboutStarter(state.inputs)) return [];
  return [...state.codebaseStarterFiles, ...state.codebaseEarlierFromStarter];
}

/**
 * "7 of 19 changed files", with the starter files open to questions and the
 * number left out when there are any.
 *
 * @param {RunState} state
 */
function fileCounts(state) {
  const changed = state.allFiles.length;
  const leftOut = changed - state.files.length;
  const starter = starterCandidates(state).length;
  return {
    assessed: `**${fmtNum(state.files.length)} of ${fmtNum(changed)} changed file${changed === 1 ? '' : 's'}**`,
    starter:
      starter > 0
        ? [`**${fmtNum(starter)} starter file${starter === 1 ? '' : 's'}** open to questions`]
        : [],
    leftOut: leftOut > 0 ? [`**${fmtNum(leftOut)} left out**`] : [],
  };
}

/** @param {RunState} state */
function renderHeadline(state) {
  const { assessed, starter, leftOut } = fileCounts(state);
  const counts = [];
  if (state.questionsGenerated !== null) {
    counts.push(`**${fmtNum(state.questionsGenerated)} questions**`);
  }
  counts.push(`${assessed} assessed`);

  const links = [];
  if (state.issueUrl) {
    links.push(`[Assessment issue #${state.issueNumber}](${state.issueUrl})`);
  }
  if (state.pdfUrl) links.push(`[Download PDF](${state.pdfUrl})`);

  return [counts.join(' from '), ...starter, ...leftOut, ...links].join(' · ');
}

/**
 * The banner of a preview_only run: what would be assessed, and that nothing
 * was. The second part is said every time, so nobody takes a preview's green
 * tick for an assessment.
 *
 * @param {RunState} state
 */
function renderPreviewHeadline(state) {
  const { assessed, starter, leftOut } = fileCounts(state);
  const empty = state.previewEmpty;
  const lines = [
    empty
      ? `**Nothing would be assessed: ${empty.cause}**`
      : [`${assessed} would be assessed`, ...starter, ...leftOut].join(' · '),
    'This run was a preview (`preview_only`): the AI was not called, and no questions, issue ' +
      'or PDF were produced. An assessment from an earlier run is unchanged.',
  ];
  if (empty) {
    lines.push(empty.detail);
    if (empty.checks.length > 0) {
      lines.push(`### What to check\n\n${empty.checks.map((c) => `- ${c}`).join('\n')}`);
    }
  }
  return lines.join('\n\n');
}

/** Where an exclude pattern comes from, in a few words (see detectStack). */
function describeOrigin(origin) {
  const where = origin?.folder ? ` in ${refCode(`${origin.folder}/`)}` : '';
  switch (origin?.kind) {
    case 'yours':
      return '`additional_exclude_patterns`';
    case 'template':
      return `${origin.template.split('/').pop()} template${where}`;
    case 'project':
      return `project files${where}`;
    case 'fallback':
      return 'fallback list';
    case 'always':
      return origin.label ? `always left out: ${origin.label}` : 'always left out';
    default:
      return '—';
  }
}

/**
 * The stack templates behind a run's exclude patterns, for the configuration
 * table. A run that detected them shows the stack_templates value that would
 * set the same ones, so an instructor can copy it from a preview run.
 *
 * @param {RunState} state
 */
function renderStackSetting(state) {
  const { pinned, entries } = state.stack;
  const list = entries.length > 0 ? cellCode(entries.join(', ')) : '';
  if (pinned) {
    return list
      ? `set by \`stack_templates\`: ${list}`
      : 'no entry in `stack_templates` names a known template; fallback list used ⚠️';
  }
  return list
    ? `detected in this repository: ${list}`
    : 'none detected in this repository; fallback list used';
}

/**
 * The warning that some files left out may be the student's own work (see
 * mayBeOwnWork). It sits under the headline because it is the one thing in a
 * summary an instructor may need to act on, and the detected patterns that
 * cause it are the ones nobody wrote down.
 *
 * @param {RunState} state
 */
function renderOwnWorkWarning(state) {
  const flagged = state.ownWorkFiles;
  if (flagged.length === 0) return '';
  const shown = flagged
    .slice(0, SUMMARY_COLLISION_FILE_LIMIT)
    .map(
      ({ filepath, pattern, origin }) =>
        `${refCode(filepath)} (${refCode(pattern)}, ${describeOrigin(origin)})`,
    );
  const remainder = flagged.length - shown.length;
  const n = flagged.length;
  // Under stack_templates the instructor chose the templates, not their patterns.
  const source = state.stack.pinned
    ? 'a stack template pattern (`stack_templates`)'
    : 'a pattern detected from this repository';
  return (
    `⚠️ **${fmtNum(n)} source file${n === 1 ? ' was' : 's were'} left out by ${source}, ` +
    `not one the instructor wrote**, and may be work that should be ` +
    `assessed: ${shown.join(', ')}${remainder > 0 ? `, and ${fmtNum(remainder)} more` : ''}. ` +
    `Build output is rightly left out. To assess a file, name it or its pattern in ` +
    `\`exclude_pattern_overrides\`.`
  );
}

/** @param {RunState} state */
function renderOverview(state) {
  const rows = [
    ...(state.targeted ? [['Repository', repoLink(state.repoSlug)]] : []),
    ['Assignment', state.assignmentName ? `\`${state.assignmentName}\`` : '—'],
    ...(state.inputs?.questionSet.slug
      ? [
          [
            'Question set',
            `${refCode(state.inputs.questionSet.name)} (folder ${refCode(`${QUESTION_SET_MARK}${state.inputs.questionSet.slug}`)})`,
          ],
        ]
      : []),
    [
      'Student',
      state.studentLogin
        ? `@${state.studentLogin}`
        : state.submitter
          ? `\`${state.submitter}\``
          : '—',
    ],
    state.tagName
      ? [
          'Submission tag',
          `${refCode(state.tagName)} (group ${refCode(state.tagPattern)})` +
            (state.previousTagName ? ` · changes since ${refCode(state.previousTagName)}` : ''),
        ]
      : ['Branch', state.branchName ? `\`${state.branchName}\`` : '—'],
    [
      state.inputs?.previewOnly ? 'Commits compared' : 'Commits assessed',
      `${commitLink(state.repoSlug, state.baseSha)} → ${commitLink(state.repoSlug, state.headSha)}`,
    ],
  ];
  return table(['', ''], rows);
}

/**
 * The candidate files: every file a question may be about, grouped by whose
 * code it is. The files the student changed come first, with their line
 * counts; under starter_code: ask, the starter files follow, which are sent
 * as context and so appear nowhere else among the files. An instructor
 * checking a preview sees every file the questions can come from in one
 * place.
 *
 * @param {RunState} state
 */
function renderCandidateFiles(state) {
  const inputs = state.inputs;
  if (!inputs || state.files.length === 0) return '';

  const preview = inputs.previewOnly;
  const starter = starterCandidates(state);
  const sections = [renderStudentFiles(state)];
  if (starter.length > 0) {
    const earlier = new Set(state.codebaseEarlierFromStarter);
    const shown = starter.slice(0, SUMMARY_FILE_TABLE_LIMIT);
    const rows = shown.map((f) => [
      `\`${f}\``,
      earlier.has(f)
        ? 'its unchanged starter lines (the student changed it before this submission)'
        : 'the whole file',
    ]);
    const limit = maxStarterQuestions(inputs.numQuestions, inputs.starterQuestionsOneIn);
    sections.push(
      `#### Starter code (${fmtNum(starter.length)})\n\n` +
        `Code from the first commit, sent as context. Up to ${fmtNum(limit)} of the ` +
        `${fmtNum(inputs.numQuestions)} questions ${preview ? 'could' : 'may'} be about ` +
        `starter code alone (\`starter_code: ask\`).\n\n` +
        table(['File', 'Open to questions'], rows) +
        overflowNote(starter.length, shown.length),
    );
  }

  const omitted = state.codebaseContextOmitted;
  const notSent =
    omitted.length > 0
      ? `\n${fmtNum(omitted.length)} other file${omitted.length === 1 ? ' was' : 's were'} ` +
        `left out of the context to stay within \`codebase_context_max_chars\` ` +
        `(${fmtNum(inputs.codebaseContextMaxChars)}), so the AI ${preview ? 'would not see' : 'did not see'} ` +
        `${omitted.length === 1 ? 'it' : 'them'}: ${fileListCell([{ label: 'Not sent', files: omitted }])}\n`
      : '';

  return (
    `### Candidate files\n\n` +
    `The files questions ${preview ? 'could' : 'may'} be about.\n\n` +
    sections.join('\n') +
    notSent
  );
}

/**
 * The student's changed files among the candidates, with the lines added and
 * removed in each.
 *
 * @param {RunState} state
 */
function renderStudentFiles(state) {
  const statByPath = new Map(state.fileStats.map((s) => [s.filepath, s]));
  const shown = state.files.slice(0, SUMMARY_FILE_TABLE_LIMIT);
  const rows = shown.map((f) => {
    const stat = statByPath.get(f);
    if (!stat) return [`\`${f}\``, '—', '—'];
    if (stat.added === null) return [`\`${f}\``, '_binary_', '_binary_'];
    return [`\`${f}\``, `+${fmtNum(stat.added)}`, `−${fmtNum(stat.removed)}`];
  });

  const totals = state.fileStats.reduce(
    (acc, s) => ({
      added: acc.added + (s.added ?? 0),
      removed: acc.removed + (s.removed ?? 0),
    }),
    { added: 0, removed: 0 },
  );

  const sizes = [];
  if (state.diffChars !== null) sizes.push(`diff ${fmtNum(state.diffChars)} chars`);
  if (state.rawChars !== null && state.strippedChars !== null) {
    sizes.push(
      state.rawChars === state.strippedChars
        ? `code ${fmtNum(state.rawChars)} chars (comments kept)`
        : `code ${fmtNum(state.rawChars)} → ${fmtNum(state.strippedChars)} chars after comment stripping`,
    );
  }

  const preview = state.inputs?.previewOnly;
  // Under ask, a starter file the student edited keeps its unchanged starter
  // lines open to questions too.
  const starterLines =
    state.inputs && asksAboutStarter(state.inputs) ? ', and to its unchanged starter lines' : '';
  const marked =
    state.markedFiles.length > 0
      ? `\n${fmtNum(state.markedFiles.length)} of these file(s) existed before this submission, ` +
        `so questions ${preview ? 'would be' : 'were'} limited to the lines added or changed in it` +
        `${starterLines}.\n`
      : '';

  return (
    `#### Changed by the student (${fmtNum(state.files.length)})\n\n` +
    table(['File', 'Added', 'Removed'], rows) +
    overflowNote(state.files.length, shown.length) +
    `\n**Total:** +${fmtNum(totals.added)} / −${fmtNum(totals.removed)} lines` +
    (sizes.length > 0 ? ` · ${sizes.join(' · ')}` : '') +
    `\n` +
    marked
  );
}

/**
 * The context files no question may be about: starter files under
 * starter_code: context, and the student's earlier work. They are listed
 * apart from the candidates so that sending a file is never taken for
 * opening it to questions.
 *
 * @param {RunState} state
 */
function renderBackgroundFiles(state) {
  const starter = new Set(starterCandidates(state));
  const groups = [
    { label: 'Starter code', files: state.codebaseStarterFiles },
    { label: 'Earlier work', files: state.codebaseEarlierFiles },
  ].map((g) => ({ ...g, files: g.files.filter((f) => !starter.has(f)) }));
  const total = groups.reduce((n, g) => n + g.files.length, 0);
  if (total === 0) return '';

  const preview = state.inputs?.previewOnly;
  const rows = groups.flatMap((g) => g.files.map((f) => [`\`${f}\``, g.label]));
  const shown = rows.slice(0, SUMMARY_FILE_TABLE_LIMIT);
  return (
    `### Background files (${fmtNum(total)})\n\n` +
    `Not changed in this submission. ${preview ? 'Would be sent' : 'Sent'} so the AI can see ` +
    `what the student's code uses, but never asked about.\n\n` +
    table(['File', 'Kind'], shown) +
    overflowNote(rows.length, shown.length)
  );
}

/**
 * The configuration block doubles as the run's provenance record: it shows the
 * settings the run actually used, rendered, rather than leaving them to be
 * diffed out of the workflow YAML across every student repository. Nothing here
 * is secret — all of it is already readable in that workflow file — but a value
 * that has drifted from the assignment's intent is far easier to spot here.
 *
 * @param {RunState} state
 */
function renderConfiguration(state) {
  const i = state.inputs;
  if (!i) return '';

  const flag = (on) => (on ? ' ⚠️' : '');
  const rows = [
    ['Provider', `\`${i.aiProvider}\``],
    ['Model', `\`${i.aiModel}\``],
    [
      'Temperature',
      typeof i.aiTemperature === 'number' ? String(i.aiTemperature) : 'model default',
    ],
    [
      'Reasoning effort',
      i.aiReasoningEffort === 'default' ? 'model default' : `\`${i.aiReasoningEffort}\``,
    ],
    [
      'Questions requested',
      `${fmtNum(i.numQuestions)}${
        state.questionsGenerated !== null && state.questionsGenerated !== i.numQuestions
          ? ` (${fmtNum(state.questionsGenerated)} generated)`
          : ''
      }`,
    ],
    ['Question emphasis', `\`${i.questionEmphasis}\``],
    [
      'Comments kept in assessed code',
      `${i.keepComments ? '**yes**' : 'no'}${flag(i.keepComments)}`,
    ],
    ['Answers shown to student', `${i.includeAnswers ? '**YES**' : 'no'}${flag(i.includeAnswers)}`],
    ['Starter code', renderStarterCodeSetting(state)],
    ...(state.tagName && !i.tagRange ? [['Tag diff base', `\`${i.tagDiffBase}\``]] : []),
    ...(i.tagRange ? [['Tag range', `\`${tagRangeText(i.tagRange)}\``]] : []),
    // Earlier work exists only once the base moves past the first commit.
    ...(state.tagName || i.tagRange || i.baseSha
      ? [['Previous work', `\`${i.previousWork}\``]]
      : []),
    ['Repository labels', i.labelRepos ? 'on' : '**off**'],
    ['Manual SHA override', i.baseSha || i.headSha ? `**in effect**${flag(true)}` : 'none'],
    [
      'Exclude patterns',
      `${fmtNum(state.excludePatterns.length)} applied` +
        (i.additionalExcludePatterns.length > 0
          ? `, ${fmtNum(i.additionalExcludePatterns.length)} from \`additional_exclude_patterns\``
          : '') +
        (state.excludePatternOverrides.length > 0
          ? `, ${fmtNum(state.excludePatternOverrides.length)} re-included by \`exclude_pattern_overrides\``
          : ''),
    ],
    ['Stack templates', renderStackSetting(state)],
    [
      'Assignment context',
      state.assignmentContextFiles.length > 0
        ? state.assignmentContextFiles.map((f) => `\`${f}\``).join(', ')
        : 'none',
    ],
    ['Codebase context', renderCodebaseContextSetting(state)],
  ];

  let note = '';
  if (i.includeAnswers) {
    note +=
      `\n⚠️ **\`include_answers\` is enabled — the student report contains the answers.** ` +
      `This defeats the assessment; it should be \`false\` in almost all cases.\n`;
  }

  return details('Configuration used by this run', table(['Setting', 'Value'], rows) + note);
}

/**
 * The files-left-out section: every changed file that is not assessed, one
 * row per pattern that removed any, largest group first, with where the
 * pattern comes from, then the files with no text to assess, by why. A student
 * asking why a file was not assessed, or an instructor checking their
 * patterns, finds the answer and the pattern to override in one place.
 *
 * @param {RunState} state
 */
function renderLeftOutFiles(state) {
  const excluded = state.excludedFiles;
  const skipped = state.skippedFiles;
  if (excluded.length === 0 && skipped.length === 0) return '';

  const flagged = new Set(state.ownWorkFiles.map((f) => f.filepath));
  const byPattern = new Map();
  for (const { filepath, pattern, origin } of excluded) {
    if (!byPattern.has(pattern)) byPattern.set(pattern, { origin, files: [] });
    byPattern.get(pattern).files.push(filepath);
  }
  const groups = [...byPattern]
    .sort(([pa, a], [pb, b]) => b.files.length - a.files.length || pa.localeCompare(pb))
    .map(([pattern, { origin, files }]) => ({
      label: pattern ? cellCode(pattern) : 'no pattern recorded',
      from: describeOrigin(origin) + (files.some((f) => flagged.has(f)) ? ' ⚠️' : ''),
      files: [...files].sort(),
    }));
  // No pattern removed these, and no override brings them back.
  for (const [reason, label] of [
    ['binary', 'binary files'],
    ['deleted', 'deleted files'],
  ]) {
    const files = skipped.filter((s) => s.reason === reason).map((s) => s.filepath);
    groups.push({ label, from: 'no text to assess', files: files.sort() });
  }

  const rows = fileLists(groups).map(({ label, from, files, list }) => [
    label,
    from,
    `<details><summary>${fmtNum(files.length)} file${files.length === 1 ? '' : 's'}</summary>${list}</details>`,
  ]);

  let note = '';
  if (excluded.length > 0) {
    // A file that may be the student's own work is the likeliest to be wanted
    // back, and a better example than whichever path sorts first.
    const example = (state.ownWorkFiles[0] ?? excluded[0]).filepath;
    note +=
      `\nRe-include an excluded file with \`exclude_pattern_overrides\` — pass the exact path ` +
      `(e.g. ${refCode(example)}) or the pattern that matched it.\n`;
  }
  if (state.protectedFiles.length > 0) {
    const n = state.protectedFiles.length;
    note +=
      `\n${fmtNum(n)} excluded file${n === 1 ? '' : 's'} matched \`exclude_pattern_overrides\` ` +
      `but ${n === 1 ? 'was' : 'were'} kept out (e.g. ${refCode(state.protectedFiles[0].filepath)}): ` +
      `environment files, lock files and dependency folders are re-included only by an override ` +
      `that names them, such as the file's own path.\n`;
  }

  return (
    `### Files left out\n\n` +
    `${fmtNum(excluded.length + skipped.length)} of ${fmtNum(state.allFiles.length)} changed ` +
    `files, by the pattern or rule that left them out.\n\n` +
    table(['Pattern or rule', 'From', 'Files'], rows) +
    note
  );
}

/**
 * The starter_code row of the configuration table. Under ask it also counts
 * the questions about starter code alone, once there are questions.
 *
 * @param {RunState} state
 */
function renderStarterCodeSetting(state) {
  const mode = state.inputs?.starterCode;
  if (mode !== 'ask' || state.questionsGenerated === null) return `\`${mode}\``;
  return (
    `\`ask\` — ${fmtNum(state.starterQuestions)} question${state.starterQuestions === 1 ? '' : 's'} ` +
    `about starter code alone (limit ${fmtNum(state.starterQuestionLimit)})`
  );
}

/**
 * Whether starter code may be asked about: starter_code: ask, with a question
 * set large enough to allow any (see maxStarterQuestions). Otherwise starter
 * lines are neither marked nor askable, so the prompt never shows an `s`
 * marker it does not explain.
 *
 * @param {Inputs} inputs
 */
function asksAboutStarter(inputs) {
  return (
    inputs.starterCode === 'ask' &&
    maxStarterQuestions(inputs.numQuestions, inputs.starterQuestionsOneIn) > 0
  );
}

/**
 * Whether a run's settings send any codebase context: starter code or earlier work.
 *
 * @param {Inputs} inputs
 */
function wantsCodebaseContext(inputs) {
  return (
    inputs.starterCode === 'context' ||
    inputs.starterCode === 'ask' ||
    inputs.previousWork === 'context'
  );
}

/**
 * The codebase context row of the configuration table: the counts only. The
 * files are listed under the candidate and background files.
 *
 * @param {RunState} state
 */
function renderCodebaseContextSetting(state) {
  if (!state.inputs || !wantsCodebaseContext(state.inputs)) return 'off';
  if (state.codebaseContextChars === null) return 'on — not used by this run';
  const starter = state.codebaseStarterFiles.length;
  const earlier = state.codebaseEarlierFiles.length;
  return (
    `on — ${fmtNum(starter)} starter file${starter === 1 ? '' : 's'}, ` +
    `${fmtNum(earlier)} file${earlier === 1 ? '' : 's'} of earlier work, ` +
    `${fmtNum(state.codebaseContextChars)} chars` +
    (state.codebaseContextOmitted.length > 0
      ? `, ${fmtNum(state.codebaseContextOmitted.length)} left out for size`
      : '')
  );
}

/**
 * Renders the label_repos outcome for the delivery table. Each surface reports
 * separately because they are separate API calls that can disagree — a topic
 * can be written while the description is refused — and a single combined
 * status would hide which of the two actually landed.
 *
 * @param {RunState} state
 */
function renderRepoLabels(state) {
  const label = {
    applied: '✅ written',
    unchanged: '✅ already current',
    'too-long': '⚠️ skipped — description would exceed the length limit',
    failed: `❌ failed${state.repoLabelError ? ` — ${state.repoLabelError}` : ''}`,
  };
  const parts = [];
  if (state.repoLabelTopic !== 'skipped') {
    parts.push(`topic — ${label[state.repoLabelTopic] ?? '—'}`);
  }
  if (state.repoLabelDescription !== 'skipped') {
    parts.push(`description — ${label[state.repoLabelDescription] ?? '—'}`);
  }
  if (parts.length > 0) return parts.join('<br>');
  if (!state.inputs?.labelRepos) return '— turned off';
  return '— not configured';
}

/** @param {RunState} state */
function renderDelivery(state) {
  const rows = [
    [
      'Assessment issue',
      state.issueUrl ? `✅ [#${state.issueNumber}](${state.issueUrl})` : '❌ not posted',
    ],
    [
      'PDF',
      state.pdfUrl
        ? `✅ [attached to release](${state.pdfUrl})`
        : `⚠️ not attached${state.pdfError ? ` — ${state.pdfError}` : ''}`,
    ],
    [
      'Instructor copy',
      {
        delivered: '✅ written',
        skipped: '— not configured',
        unresolved: `⚠️ skipped — ${state.identityError}`,
        failed: `❌ failed${state.instructorError ? ` — ${state.instructorError}` : ''}`,
      }[state.instructorDelivery] ?? '—',
    ],
    ['Repository labels', renderRepoLabels(state)],
  ];
  return `### Delivery\n\n${table(['Output', 'Status'], rows)}`;
}

/** @param {RunState} state */
function renderNotes(state) {
  const notes = [...state.diagnostics];
  if (state.tagName && state.submissionCount !== null) {
    if (state.submissionCounted && state.submissionCount >= 2) {
      notes.push(
        `This is the ${ordinal(state.submissionCount)} submission under this tag — the previous ` +
          `questions were replaced, and the resubmission is recorded for the instructor.`,
      );
    }
  } else if (state.tagMoved) {
    notes.push('This tag had been pushed before, so this run is a resubmission.');
  }
  if (state.questionsWithheld > 0) {
    // Count only. The guard that caught it stays out of the student's view so a
    // prompt-injection attempt gets no feedback on which attempts landed.
    notes.push(
      `${fmtNum(state.questionsWithheld)} question(s) were withheld from the student report pending instructor review.`,
    );
  }
  if (notes.length === 0) return '';
  return `### Notes\n\n${notes.map((n) => `- ${n}`).join('\n')}\n`;
}

/**
 * Writes the job summary. Never throws: a summary is a convenience, and losing
 * it must not cost the run or mask the real diagnosis.
 *
 * @param {RunState} state
 */
async function writeRunSummary(state) {
  if (state.handled) return;

  try {
    const preview = state.inputs?.previewOnly === true;
    const heading = state.failureMessage
      ? `GrillMyCode — ${preview ? 'preview' : 'run'} failed`
      : preview
        ? 'GrillMyCode — file preview, no questions generated'
        : 'GrillMyCode — assessment questions generated';

    const banner = state.failureMessage
      ? `❌ **${state.failureMessage}**\n\nThe sections below show how far the run got before it stopped.`
      : preview
        ? renderPreviewHeadline(state)
        : renderHeadline(state);

    // Assembled as discrete blocks and joined with a blank line: the <details>
    // and table blocks only render as HTML/markdown when a blank line separates
    // them from the block above.
    const blocks = [
      `## 🔥 ${heading}${headingTarget(state)}`,
      banner,
      renderOwnWorkWarning(state),
      renderOverview(state),
      renderCandidateFiles(state),
      renderBackgroundFiles(state),
      renderLeftOutFiles(state),
      // A preview delivers nothing, so it has no delivery to report.
      preview ? '' : renderDelivery(state),
      renderConfiguration(state),
      renderNotes(state),
    ];

    const md = blocks
      .map((b) => b.trim())
      .filter(Boolean)
      .join('\n\n')
      .concat('\n');

    await core.summary.addRaw(md).write();
  } catch (err) {
    // Never fail the run over the summary — but say so out loud. This catch
    // once hid a TypeError that discarded the summary on every successful run,
    // and at core.debug nobody saw it.
    core.warning(`Could not write job summary: ${err.message}`);
  }
}

/**
 * Reports a run that produced no assessment, and decides whether that ends the
 * run as a success or a failure.
 *
 * The two reasons need different fixes, so each gets its own message and its own
 * "what to check" list rather than a shared one naming filters that may not be
 * involved. Everything is also written to the job summary: a warning annotation
 * shows on the run page but not in a list of runs, so an instructor scanning a
 * cohort sees an unbroken row of green ticks and no indication that one of the
 * repositories was never assessed.
 *
 * Failing is opt-in via fail_on_empty_assessment because both reasons occur
 * normally at accept time — see that input's description in action.yml.
 *
 * @param {object} found
 * @param {string} found.reason
 * @param {string} found.baseSha
 * @param {string} found.headSha
 * @param {string[]} found.allFiles
 * @param {string[]} found.excludePatterns
 * @param {Inputs} found.inputs
 * @param {RunState} found.state
 */
async function reportEmptyAssessment({
  reason,
  baseSha,
  headSha,
  allFiles,
  excludePatterns,
  inputs,
  state,
}) {
  const { cause, detail, checks } = explainEmptyAssessment({
    reason,
    baseSha,
    headSha,
    allFiles,
    excludePatterns,
    inputs,
  });
  const headline = `No assessment questions generated: ${cause}`;

  // The summary is the part an instructor can actually find later; the
  // annotation only makes the run page show something is off.
  try {
    await core.summary
      .addHeading(`GrillMyCode: no assessment questions generated${headingTarget(state)}`, 2)
      .addRaw(
        `${state.targeted ? `Repository: ${repoLink(state.repoSlug)}\n\n` : ''}` +
          `**${headline}**\n\n${detail}\n`,
      )
      .addHeading('What to check', 3)
      .addList(checks)
      .addRaw(
        `\nNo questions, issue or PDF were produced by this run. ` +
          (inputs.failOnEmptyAssessment
            ? 'The run is marked as failed because `fail_on_empty_assessment` is enabled.'
            : 'The run is reported as successful; set `fail_on_empty_assessment: "true"` to have this fail instead.'),
      )
      .write();
  } catch (err) {
    // A summary is a convenience, never a reason to lose the actual diagnosis.
    core.debug(`Could not write job summary: ${err.message}`);
  }

  const logMessage = `${headline} ${detail}`;
  if (inputs.failOnEmptyAssessment) {
    core.setFailed(logMessage);
  } else {
    core.warning(logMessage);
  }
}

/**
 * Why a run has nothing to assess, as { cause, detail, checks }: the cause in
 * a clause, a sentence or two of explanation, and what to check. Shared by
 * reportEmptyAssessment and the summary of a preview_only run, which reports
 * the same finding without it being an outcome.
 *
 * @param {object} found
 * @param {string} found.reason
 * @param {string} found.baseSha
 * @param {string} found.headSha
 * @param {string[]} found.allFiles
 * @param {string[]} found.excludePatterns
 * @param {Inputs} found.inputs
 */
function explainEmptyAssessment({ reason, baseSha, headSha, allFiles, excludePatterns, inputs }) {
  const shortBase = baseSha.substring(0, GIT_SHA_SHORT_LENGTH);
  const shortHead = headSha.substring(0, GIT_SHA_SHORT_LENGTH);

  let cause;
  let detail;
  let checks;

  if (reason === 'empty-range') {
    // The accept-time explanation only holds when the first commit is being
    // excluded and no SHA override is in play. With starter_code: none the
    // base is the empty tree, so a freshly accepted repository has files in
    // range and this is genuinely unexpected — saying otherwise would send the
    // reader looking for a cause that cannot apply.
    // A tag_range sets the base itself, so neither starter_code nor the moment
    // of acceptance can account for it.
    const noStarter = inputs.starterCode === 'none';
    const acceptTimeExplains = !noStarter && !inputs.baseSha && !inputs.headSha && !inputs.tagRange;
    cause = `the commit range ${shortBase}..${shortHead} contains no changed files.`;
    detail =
      `Nothing was compared, so the exclude patterns were never involved.` +
      (acceptTimeExplains
        ? ` This is expected immediately after an assignment is accepted, when the ` +
          `repository's only commit is the starter code.`
        : '');
    checks = [
      `The range assessed was \`${shortBase}..${shortHead}\`${baseSha === headSha ? ' — base and head are the same commit.' : '.'}`,
      // A range with no start tag takes its base from starter_code, so the
      // starter_code lines below explain it.
      inputs.tagRange?.from && !inputs.baseSha
        ? `\`tag_range\` is \`${tagRangeText(inputs.tagRange)}\`, so the first tag sets the base, not \`starter_code\`. The files at the end of the range are the same as at that tag, so the student's work between them changed nothing overall.`
        : noStarter
          ? '`starter_code` is **none**, so the base is the empty tree and every commit should be in range. An empty range here means the repository has no commits with files.'
          : `\`starter_code\` is **${inputs.starterCode}**, so the first commit is treated as starter code and excluded. If this is a Classroom 50 empty-repository assignment (\`--empty-repo\`), the student's own first push is that first commit — set \`starter_code: none\` so their work is assessed.`,
      inputs.baseSha || inputs.headSha
        ? 'A manual `base_sha`/`head_sha` override is set on this workflow. Check it still points at the range you intend.'
        : inputs.tagRange
          ? 'No manual SHA override is set, so the range came from `tag_range`.'
          : 'No manual SHA override is set, so the range came from the event and `starter_code`.',
    ];
  } else {
    // Only claim the accept-time explanation when the excluded set actually is
    // the Classroom 50 setup commit. Asserting it for an arbitrary set of
    // excluded files would point the reader at a cause that is not theirs.
    const isClassroomSetupCommit = allFiles.length === 1 && allFiles[0] === '.classroom50.yaml';
    cause = `all ${allFiles.length} changed file(s) were removed by the exclude patterns.`;
    detail =
      `Files did change in ${shortBase}..${shortHead}, but none survived filtering, ` +
      `so there was nothing to send to the AI.` +
      (isClassroomSetupCommit
        ? ` This is the Classroom 50 setup commit, so this is expected immediately ` +
          `after the assignment is accepted and before the student has pushed any work.`
        : '');
    // A whole excluded tree can run to hundreds of paths; enough to identify the
    // pattern at fault is enough, and the full list is already in the run log.
    const shown = allFiles.slice(0, EMPTY_ASSESSMENT_FILE_LIST_LIMIT);
    const remainder = allFiles.length - shown.length;
    const stackSource =
      inputs.stackTemplates?.length > 0 ? '`stack_templates`' : 'auto-detected stack';
    checks = [
      `Excluded files: ${shown.map((f) => `\`${f}\``).join(', ')}` +
        (remainder > 0 ? `, and ${remainder} more (full list in the run log).` : ''),
      `Re-include any of these with \`exclude_pattern_overrides\` — pass the exact path (e.g. \`${allFiles[0]}\`) or the default pattern that matched it.`,
      `${excludePatterns.length} exclude pattern(s) were applied, combining the ${stackSource} patterns with \`additional_exclude_patterns\`. The full list is in the run log above.`,
    ];
  }

  return { cause, detail, checks };
}

/**
 * Ends a preview_only run: says in the log, and in a notice on the run page,
 * what it found and that it produced nothing. The summary, written when the
 * run finishes, carries the detail.
 *
 * @param {RunState} state
 */
function reportPreview(state) {
  const changed = state.allFiles.length;
  const found = state.previewEmpty
    ? `nothing would be assessed: ${state.previewEmpty.cause}`
    : `${state.files.length} of ${changed} changed file(s) would be assessed.`;
  core.notice(
    `Preview only (preview_only): ${found} The AI was not called, and no questions, issue or ` +
      `PDF were produced. See the run summary for the files.`,
    { title: 'GrillMyCode file preview' },
  );
}

/**
 * Reads the rest of the codebase to send as context: every file at the head
 * that passes the exclude patterns, did not change in the assessed range, and
 * was not touched by the bot commits skip_committers stepped over. Those are
 * the files the assessment itself leaves out, and they come in two kinds:
 *
 *   starter — unchanged since the first commit, so code the student was given.
 *             Sent under starter_code: context or ask. With starter_code: none
 *             the first commit is the student's own work, so there are none.
 *   earlier — changed before the range but not in it: the student's own work
 *             from an earlier submission, once tag_diff_base, tag_range or
 *             base_sha moves the base past the first commit. Sent under previous_work:
 *             context. A starter file the student changed before the range is
 *             earlier work too, headed as having begun as starter code, and
 *             under ask its lines still as given may be asked about. Under
 *             previous_work: ignore it is not sent at all: its first-commit
 *             copy would show the AI code the student has since replaced.
 *
 * A file unchanged in the range is identical at the base and the head, so a
 * starter file read here is byte-for-byte the first commit's copy.
 *
 * Records what it chose on `state` and returns `{ starterContent,
 * earlierContent, sources, earlierFromStarter, earlierStarterLines }` ('' for
 * a kind with nothing to send; see selectCodebaseContext).
 *
 * @param {object} run
 * @param {RunState} run.state
 * @param {Inputs} run.inputs
 * @param {string} run.baseSha
 * @param {string} run.headSha
 * @param {{ from: string, to: string } | null} run.skippedRange
 * @param {string[]} run.files
 * @param {string[]} run.excludePatterns
 * @param {string[]} run.caseInsensitivePatterns
 */
function loadCodebaseContext({
  state,
  inputs,
  baseSha,
  headSha,
  skippedRange,
  files,
  excludePatterns,
  caseInsensitivePatterns,
}) {
  const none = {
    starterContent: '',
    earlierContent: '',
    sources: [],
    earlierFromStarter: false,
    earlierStarterLines: 0,
  };
  if (baseSha === GIT_EMPTY_TREE_SHA) {
    core.info(
      'Codebase context: the whole history is being assessed, so there is no other code to add.',
    );
    state.codebaseContextChars = 0;
    return none;
  }

  const sendStarter = inputs.starterCode === 'context' || inputs.starterCode === 'ask';
  const sendEarlier = inputs.previousWork === 'context';
  const found = findCodebaseContextFiles({
    baseSha,
    headSha,
    firstCommit: inputs.starterCode === 'none' ? null : getFirstCommit(),
    excludePatterns,
    excludePatternOverrides: inputs.excludePatternOverrides,
    caseInsensitivePatterns,
    assessedFiles: files,
    skippedRange,
  }).filter((f) => (f.kind === 'starter' ? sendStarter : sendEarlier));
  const askStarter = asksAboutStarter(inputs);
  const kindOf = new Map(found.map((f) => [f.filepath, f.kind]));
  let candidates = found.map(({ filepath, content }) => ({ filepath, content }));
  // An earlier file that began as starter code carries its first-commit copy.
  // Only under ask are its lines compared with it, so only then is it processed.
  let starterCopies = found
    .filter((f) => f.starterCopy !== undefined)
    .map(({ filepath, starterCopy }) => ({ filepath, content: starterCopy }));
  if (!inputs.keepComments) {
    const stripped = stripCommentsFromFiles(candidates);
    candidates = stripped.strippedFiles;
    // A file sent with its comments is compared with its first-commit copy
    // unstripped too, as the assessed files are with their earlier copies.
    const toStrip = starterCopies.filter((f) => !stripped.commentsKept.includes(f.filepath));
    if (askStarter && toStrip.length > 0) {
      const strippedCopies = new Map(
        stripCommentsFromFiles(toStrip).strippedFiles.map((f) => [f.filepath, f.content]),
      );
      starterCopies = starterCopies.map((f) => ({
        ...f,
        content: strippedCopies.get(f.filepath) ?? f.content,
      }));
    }
  }
  const starterCopyOf = new Map(starterCopies.map((f) => [f.filepath, f.content]));
  const selection = selectCodebaseContext(
    candidates.map((f) => ({
      ...f,
      kind: kindOf.get(f.filepath),
      ...(starterCopyOf.has(f.filepath) && { starterCopy: starterCopyOf.get(f.filepath) }),
    })),
    files,
    inputs.codebaseContextMaxChars,
    { askStarter },
  );
  const {
    starterContent,
    earlierContent,
    sources,
    starterFiles,
    earlierFiles,
    omitted,
    earlierFromStarter,
    earlierStarterLines,
  } = selection;
  state.codebaseStarterFiles = starterFiles;
  state.codebaseEarlierFiles = earlierFiles;
  state.codebaseEarlierFromStarter = earlierFiles.filter((f) => starterCopyOf.has(f));
  state.codebaseContextOmitted = omitted;
  state.codebaseContextChars = starterContent.length + earlierContent.length;

  core.info(
    `Codebase context: ${starterFiles.length} starter file(s)` +
      (starterFiles.length > 0 ? ` (${starterFiles.join(', ')})` : '') +
      `, ${earlierFiles.length} file(s) of earlier work` +
      (earlierFiles.length > 0 ? ` (${earlierFiles.join(', ')})` : '') +
      `, ${state.codebaseContextChars} characters.`,
  );
  if (omitted.length > 0) {
    core.warning(
      `Codebase context: ${omitted.length} file(s) left out to stay within ` +
        `codebase_context_max_chars (${inputs.codebaseContextMaxChars}): ${omitted.join(', ')}.`,
    );
    state.diagnostics.push(
      `${fmtNum(omitted.length)} file(s) were left out of the codebase context to stay within ` +
        `\`codebase_context_max_chars\`.`,
    );
  }
  return { starterContent, earlierContent, sources, earlierFromStarter, earlierStarterLines };
}

// ─── Entry Point ─────────────────────────────────────────────────────────────

async function run() {
  // Filled in as the run progresses and flushed in the finally below, so a run
  // that throws part-way still reports how far it got.
  const state = createRunState();

  try {
    const inputs = readInputs();
    state.inputs = inputs;
    core.debug(
      `Resolved inputs:\n${JSON.stringify(
        {
          ...inputs,
          githubToken: '[REDACTED]',
          apiKey: inputs.apiKey ? '[REDACTED]' : '',
          instructorRepoToken: inputs.instructorRepoToken ? '[REDACTED]' : '',
          // Undocumented; kept out of the student-visible log.
          logPrompt: undefined,
        },
        null,
        2,
      )}`,
    );
    const octokit = github.getOctokit(inputs.githubToken, {
      headers: { 'X-GitHub-Api-Version': GITHUB_API_VERSION },
    });
    // Prevent the external API key from appearing in workflow logs.
    if (inputs.apiKey && inputs.apiKey !== inputs.githubToken) {
      core.setSecret(inputs.apiKey);
    }
    if (inputs.instructorRepoToken) {
      core.setSecret(inputs.instructorRepoToken);
    }

    // ── Resolve the repository to assess ────────────────────────────────────
    // The one the workflow runs in, or target_repository. Everything below
    // reads the repository, ref and commit from ctx, never from the event.
    if (inputs.targetRepository) {
      state.targeted = true;
      state.repoSlug = inputs.targetRepository;
    }
    const ctx = await resolveRunContext(github.context, octokit, inputs);
    state.repoSlug = `${ctx.repo.owner}/${ctx.repo.repo}`;

    // ── Resolve the submission tag, if a tag started this run ───────────────
    // A tag run files its assessment under the submission_tags pattern it
    // matched rather than under a branch, so the pattern is settled before
    // anything else and a mismatch fails the run before any work is done.
    const startedOnTag = resolveTagName(ctx);
    if (startedOnTag && ctx.eventName === 'push' && ctx.payload.deleted) {
      // Deleting a tag is not a submission, and there is no commit to assess.
      state.handled = true;
      core.info(`Tag "${startedOnTag}" was deleted — nothing to assess.`);
      return;
    }
    const tagName = resolveSubmissionRunTag(startedOnTag, inputs);
    let tagSlug = '';
    if (tagName) {
      const submissionTag = resolveSubmissionTag(tagName, inputs.submissionTags, ctx);
      state.tagName = tagName;
      state.tagPattern = submissionTag.pattern;
      // A push that moves an existing tag carries the old target in `before`;
      // a brand-new tag carries all zeros. Deleting and re-pushing a tag looks
      // brand-new here, which is why the instructor-repo record is the count
      // that matters and this is only the fallback.
      state.tagMoved =
        ctx.eventName === 'push' && !!ctx.payload.before && !/^0+$/.test(ctx.payload.before);
      tagSlug = submissionTag.slug;
      core.info(
        `Submission tag: ${tagName} (matched submission_tags pattern ${submissionTag.pattern})`,
      );
    }

    // ── Resolve the commit range ────────────────────────────────────────────
    const { baseSha, headSha, previousTag, skippedRange } = await resolveSHAs(
      ctx,
      octokit,
      inputs,
      {
        tagName,
      },
    );
    state.baseSha = baseSha;
    state.headSha = headSha;
    state.previousTagName = previousTag?.name ?? '';
    core.info(
      `Commit range: ${baseSha.substring(0, GIT_SHA_SHORT_LENGTH)}..${headSha.substring(0, GIT_SHA_SHORT_LENGTH)}`,
    );

    // ── Resolve the branch name, or check the tag is on the default branch ──
    let branchName = '';
    if (tagName) {
      await assertOnDefaultBranch(ctx, octokit, headSha, tagName);
    } else {
      branchName = inputs.tagRange
        ? await resolveTagRangeBranch(ctx, octokit, inputs, headSha)
        : resolveBranch(ctx);
      core.info(`Branch: ${branchName}`);
    }
    state.branchName = branchName;

    // ── Resolve the submission identity ─────────────────────────────────────
    // The assignment and submitter come from the repository name and its direct
    // collaborators only — never from who pushed, who started the run, or who
    // authored the commits (see submission-identity.js).
    const identity = await resolveSubmissionIdentity({
      octokit,
      owner: ctx.repo.owner,
      repo: ctx.repo.repo,
    });
    const { assignment: assignmentName = '', submitter = '', studentLogin = '' } = identity;
    state.assignmentName = assignmentName;
    state.submitter = submitter;
    state.studentLogin = studentLogin;
    if (identity.error) {
      state.identityError = identity.error;
      core.info(`Submission identity unresolved: ${identity.error}.`);
    } else {
      core.info(`Assignment: ${assignmentName} · Submitter: ${submitter}`);
    }

    // ── Collect changed files and apply filters ─────────────────────────────
    const allFiles = getChangedFiles(baseSha, headSha);
    state.allFiles = allFiles;
    const {
      patterns: detectedPatterns,
      origins: detectedOrigins,
      stack,
    } = await detectExcludePatterns(
      inputs.githubToken,
      ctx.repo.owner,
      ctx.repo.repo,
      headSha,
      inputs.stackTemplates,
    );
    state.stack = stack;
    const { excludePatterns, caseInsensitivePatterns, verdictOn, origins, mayBeOwnWork } =
      buildFileRules({
        detectedPatterns,
        detectedOrigins,
        additionalExcludePatterns: inputs.additionalExcludePatterns,
        excludePatternOverrides: inputs.excludePatternOverrides,
      });
    if (inputs.additionalExcludePatterns.length > 0) {
      core.info(
        `Additional exclude patterns (from input): ${inputs.additionalExcludePatterns.join(', ')}`,
      );
    }
    if (inputs.excludePatternOverrides.length > 0) {
      core.info(
        `Exclude pattern overrides (re-included): ${inputs.excludePatternOverrides.join(', ')}`,
      );
    }
    core.info(
      `Exclude patterns applied (${excludePatterns.length}):\n${excludePatterns.map((p) => `  ${p}`).join('\n')}`,
    );
    const verdicts = allFiles.map((filepath) => ({ filepath, ...verdictOn(filepath) }));
    const files = verdicts.filter((v) => v.assessed).map((v) => v.filepath);
    state.excludePatterns = excludePatterns;
    state.excludePatternOverrides = inputs.excludePatternOverrides;
    state.excludedFiles = verdicts
      .filter((v) => !v.assessed)
      .map(({ filepath, pattern }) => ({ filepath, pattern, origin: origins.get(pattern) }));
    const languageFiles = loadLanguageFiles();
    state.ownWorkFiles = languageFiles
      ? verdicts
          .filter((v) => mayBeOwnWork(v.filepath, v, languageFiles))
          .map(({ filepath, pattern }) => ({ filepath, pattern, origin: origins.get(pattern) }))
      : [];
    state.protectedFiles = verdicts
      .filter((v) => v.guard)
      .map(({ filepath, guard }) => ({ filepath, guard }));
    if (state.excludedFiles.length > 0) {
      core.info(
        `Excluded ${state.excludedFiles.length} file(s):\n` +
          state.excludedFiles.map((e) => `  ${e.filepath}  (${e.pattern})`).join('\n'),
      );
    }
    if (state.protectedFiles.length > 0) {
      core.info(
        `Kept out ${state.protectedFiles.length} file(s) that an override matched but did not ` +
          `name. Environment files, lock files and dependency folders are re-included only by ` +
          `an override that names them, such as the file's own path:\n` +
          state.protectedFiles.map((p) => `  ${p.filepath}  (${p.guard})`).join('\n'),
      );
    }
    if (state.ownWorkFiles.length > 0) {
      // A note, not a warning: build output is source code by its name too,
      // and is rightly left out, so most of these need nothing done.
      core.info(
        `${state.ownWorkFiles.length} source file(s) were left out by a pattern ` +
          `${stack.pinned ? 'from stack_templates' : 'detected from the repository'}, not one ` +
          `from additional_exclude_patterns. If any is work that should ` +
          `be assessed, name it or its pattern in exclude_pattern_overrides:\n` +
          state.ownWorkFiles.map((e) => `  ${e.filepath}  (${e.pattern})`).join('\n'),
      );
    }

    if (files.length === 0 && inputs.previewOnly) {
      // The same two findings as below, reported as what the preview found
      // rather than as how the run ended: a preview never fails for having
      // nothing to assess.
      state.previewEmpty = explainEmptyAssessment({
        reason: allFiles.length === 0 ? 'empty-range' : 'fully-excluded',
        baseSha,
        headSha,
        allFiles,
        excludePatterns,
        inputs,
      });
      // The files left out are listed by pattern in their own section.
      if (allFiles.length > 0) state.previewEmpty.checks = [];
      reportPreview(state);
      return;
    }

    if (files.length === 0) {
      // Two distinct failures reach this point and they need different fixes,
      // so report them separately rather than behind one "no files" message.
      //
      //   Empty range     — base and head resolved to the same commit, so there
      //                     were no changed files to filter in the first place.
      //   Fully excluded  — files did change, but every one was removed by the
      //                     exclude patterns.
      //
      // Both occur normally at assignment-accept time, which is why this is not
      // a failure unless the instructor opts in. See fail_on_empty_assessment.
      // reportEmptyAssessment writes its own summary; suppress the final flush
      // so the run page does not show two.
      state.handled = true;
      await reportEmptyAssessment({
        reason: allFiles.length === 0 ? 'empty-range' : 'fully-excluded',
        baseSha,
        headSha,
        allFiles,
        excludePatterns,
        inputs,
        state,
      });
      return;
    }

    // ── Read the changed files ──────────────────────────────────────────────
    // A file deleted in the range, or a binary one such as an image, gets past
    // the exclude patterns but has no text to assess. `files` stays what the
    // patterns let through; `assessedFiles` is what the AI is sent, and is the
    // list every report, log line and summary names as assessed.
    const { rawFiles, skipped } = collectRawFiles(files, headSha);
    const assessedFiles = rawFiles.map((f) => f.filepath);
    state.files = assessedFiles;
    state.skippedFiles = skipped;
    if (skipped.length > 0) {
      core.info(
        `Left out ${skipped.length} file(s) with no text to assess:\n` +
          skipped.map((s) => `  ${s.filepath}  (${s.reason})`).join('\n'),
      );
    }
    if (rawFiles.length === 0 && inputs.previewOnly) {
      state.previewEmpty = {
        cause: 'none of the changed files can be read as text.',
        detail: 'Every changed file the patterns let through was deleted or is binary.',
        checks: [],
      };
      reportPreview(state);
      return;
    }
    if (rawFiles.length === 0) {
      // Every changed file was deleted or binary. Snippets are read back out
      // of the files by line number, so there is no code to ask about.
      throw new Error(
        'None of the changed files could be read as text — they were deleted or are binary — ' +
          'so there is no code to ask questions about.',
      );
    }
    core.info(`Assessing ${assessedFiles.length} file(s): ${assessedFiles.join(', ')}`);
    state.fileStats = getDiffStat(baseSha, headSha, assessedFiles);

    // ── Fetch diff content ──────────────────────────────────────────────────
    const diff = getDiff(baseSha, headSha, assessedFiles);
    state.diffChars = diff.length;
    core.info(`Total diff size: ${diff.length} characters`);

    // ── Strip comments from changed files (unless keep_comments is set) ────
    const rawContent = buildCodeContent(rawFiles);
    state.rawChars = rawContent.length;
    core.info(`Code size before comment stripping: ${rawContent.length} characters`);

    let processedFiles;
    let commentsKept = [];
    if (inputs.keepComments) {
      core.info('Comment stripping skipped (keep_comments is true).');
      core.debug('No comments were removed from the code (keep_comments is true).');
      state.strippedChars = rawContent.length;
      processedFiles = rawFiles;
    } else {
      const stripped = stripCommentsFromFiles(rawFiles);
      const { strippedFiles, strippedCharCount } = stripped;
      ({ commentsKept } = stripped);
      core.info(`Code size after comment stripping: ${strippedCharCount} characters`);
      core.debug(
        `--- CODE AFTER COMMENT STRIPPING ---\n${buildCodeContent(strippedFiles)}\n--- END CODE AFTER COMMENT STRIPPING ---`,
      );
      state.strippedChars = strippedCharCount;
      processedFiles = strippedFiles;
    }

    // ── Mark the student's lines in files that existed before the range ────
    // The base copy is processed exactly like the head copy, so the comparison
    // is between the two versions the AI would see. With the empty tree as the
    // base every file is new and nothing is marked.
    const processedCopiesAt = (sha) => {
      let copies = collectFilesAt(
        processedFiles.map((f) => f.filepath),
        sha,
      );
      // A file sent with its comments is compared with its earlier copy
      // unstripped too, or that copy's comments would be marked as the
      // student's lines.
      if (!inputs.keepComments && copies.length > 0) {
        const toStrip = copies.filter((f) => !commentsKept.includes(f.filepath));
        const stripped = new Map(
          stripCommentsFromFiles(toStrip).strippedFiles.map((f) => [f.filepath, f]),
        );
        copies = copies.map((f) => stripped.get(f.filepath) ?? f);
      }
      return new Map(copies.map((f) => [f.filepath, f.content]));
    };
    const baseByPath = baseSha === GIT_EMPTY_TREE_SHA ? new Map() : processedCopiesAt(baseSha);
    // Under starter_code: ask, the unchanged lines that are also unchanged
    // since the first commit are marked as starter code the AI may ask about.
    // When the base is the first commit, that is every unchanged line.
    /** @type {Map<string, string> | null} */
    let starterByPath = null;
    if (asksAboutStarter(inputs) && baseSha !== GIT_EMPTY_TREE_SHA) {
      const firstCommit = getFirstCommit();
      starterByPath = firstCommit === baseSha ? baseByPath : processedCopiesAt(firstCommit);
    }
    const assessed = buildAssessedCodeContent(processedFiles, baseByPath, starterByPath);

    // The files the AI is sent, line by line, so the snippets it names by line
    // number can be read back out of them (see resolveSnippets).
    let codeContent;
    let assessedSources;
    if (assessed.markedFiles.length > 0 && assessed.addedLines === 0) {
      // Every change was to comments, whitespace or deletions, so no line is
      // the student's to ask about. Assess the files whole rather than send
      // the AI a submission with nothing in it to question.
      ({ content: codeContent, sources: assessedSources } =
        buildNumberedCodeContent(processedFiles));
      state.diagnostics.push(
        'No lines of code were added or changed once comments were set aside, so the ' +
          "assessed files were sent whole, without the student's lines marked.",
      );
      core.warning(
        'No added or changed lines of code were found in the assessed files — sending them ' +
          "whole, without marking the student's lines.",
      );
    } else {
      codeContent = assessed.content;
      assessedSources = assessed.sources;
      state.markedFiles = assessed.markedFiles;
      if (assessed.markedFiles.length > 0) {
        core.info(
          `Marked the student's lines in ${assessed.markedFiles.length} file(s) that existed ` +
            `before this submission: ${assessed.markedFiles.join(', ')}`,
        );
      }
    }

    // ── Generate questions using AI ─────────────────────────────────────────
    const { content: assignmentContext, matchedFiles: assignmentContextFiles } =
      await readAssignmentContextFiles(
        inputs.assignmentContextGlobs,
        inputs.assignmentContextMaxChars,
      );
    if (inputs.assignmentContextGlobs.length > 0 && !assignmentContext) {
      core.warning(
        `assignment_context was set but no matching files were found for: ${inputs.assignmentContextGlobs.join(', ')}. Check that the glob(s) are correct and the files exist in the repository.`,
      );
    } else if (assignmentContext) {
      core.info(`Assignment context loaded (${assignmentContext.length} characters).`);
    }
    // Paths only — the contents are instructor material and never rendered.
    state.assignmentContextFiles = assignmentContextFiles;

    const {
      starterContent: starterContext,
      earlierContent: earlierContext,
      sources: codebaseSources,
      earlierFromStarter,
      earlierStarterLines,
    } = wantsCodebaseContext(inputs)
      ? loadCodebaseContext({
          state,
          inputs,
          baseSha,
          headSha,
          skippedRange,
          files,
          excludePatterns,
          caseInsensitivePatterns,
        })
      : {
          starterContent: '',
          earlierContent: '',
          sources: [],
          earlierFromStarter: false,
          earlierStarterLines: 0,
        };
    const codebaseContextFiles = [...state.codebaseStarterFiles, ...state.codebaseEarlierFiles];
    const codeSources = [...assessedSources, ...codebaseSources];

    // ── Stop here on a preview ──────────────────────────────────────────────
    // Everything a run would send has been chosen and measured: the assessed
    // files, the files left out and the context. Nothing below is free or
    // without effect, starting with the request to the AI.
    if (inputs.previewOnly) {
      reportPreview(state);
      return;
    }

    // Distractors are stripped from every student-facing copy and are never
    // set as an output, so the instructor repository is the only place they
    // ever arrive — as the source the quiz workflow builds the multiple-choice
    // package from. Without a token for that repository they would be written,
    // paid for and discarded, so they are not asked for at all. The gate is the
    // token alone and not whether delivery will actually succeed: identity is
    // resolved by then, but letting a transient Collaborators API failure
    // change what the model is asked to write would make the questions
    // themselves depend on an unrelated API's good day.
    const includeDistractors = Boolean(inputs.instructorRepoToken);
    core.info(
      includeDistractors
        ? 'Instructor repository configured — generating multiple-choice distractors.'
        : 'No instructor_repo_token — generating correct answers only, without ' +
            'multiple-choice distractors (nothing downstream would consume them).',
    );

    // starter_code: ask. Nothing to ask about when every starter file was left
    // out and no starter line was marked, so the prompt says nothing of it.
    const starterLinesMarked = state.markedFiles.length > 0 && assessed.starterLines > 0;
    const earlierStarterMarked = earlierStarterLines > 0;
    if (
      asksAboutStarter(inputs) &&
      (starterContext || starterLinesMarked || earlierStarterMarked)
    ) {
      state.starterQuestionLimit = maxStarterQuestions(
        inputs.numQuestions,
        inputs.starterQuestionsOneIn,
      );
    }

    // The model is asked for more questions than the report will hold, since
    // some are dropped below. The starter-code cap above stays worked out from
    // num_questions: it limits the questions the report keeps.
    const spare = spareQuestions(inputs.numQuestions);
    const questionsAsked = inputs.numQuestions + spare;

    const messages = buildPrompt({
      codeContent,
      files: assessedFiles,
      numQuestions: questionsAsked,
      questionEmphasis: inputs.questionEmphasis,
      instructorContext: inputs.instructorContext,
      assignmentContext,
      includeDistractors,
      markedFiles: state.markedFiles,
      starterContext,
      earlierContext,
      starterQuestions: state.starterQuestionLimit,
      starterLinesMarked,
      earlierFromStarter,
      earlierStarterMarked,
    });
    core.debug(`Prompt messages:\n${JSON.stringify(messages, null, 2)}`);

    core.info(
      `Calling ${inputs.aiProvider} (model: ${inputs.aiModel}) to generate ${questionsAsked} questions: ` +
        `${inputs.numQuestions} requested and ${spare} spare, in case some are dropped…`,
    );

    // Held unmodified so a verbatim copy can be filed alongside the instructor
    // assessment. Everything below works on the parsed questions and is lossy —
    // arrangeQuestions deletes surplus questions outright, and a question
    // without an answer never makes it out of the parse — so without this
    // variable the model's actual reply exists nowhere after this line, and
    // diagnosing a parsing bug means re-running against a live model.
    const {
      content: aiOutput,
      parsed: reply,
      metadata: aiResponse,
    } = await callAI({
      provider: inputs.aiProvider,
      model: inputs.aiModel,
      apiKey: inputs.apiKey,
      messages,
      retryMaxAttempts: inputs.aiRetryMaxAttempts,
      temperature: inputs.aiTemperature,
      reasoningEffort: inputs.aiReasoningEffort,
      responseFormat: buildResponseFormat({
        includeDistractors,
        includeContextSummary: Boolean(inputs.instructorContext),
        questionEmphasis: inputs.questionEmphasis,
      }),
      // Snippets are resolved against the submitted code here, inside the
      // retry loop, so a reply in which no question points at it is retried
      // like one that is not JSON.
      parse: (text) => {
        const parsed = parseQuestionsReply(text);
        const resolved = resolveSnippets(parsed.questions, codeSources);
        if (resolved.questions.length === 0) {
          throw new Error(
            "no question in the reply shows lines of the student's code that were sent to it",
          );
        }
        return { ...parsed, resolved };
      },
    });
    const { contextSummary } = reply;

    if (reply.salvaged) {
      core.warning(
        `The AI reply was not complete JSON; recovered ${reply.questions.length} complete ` +
          `question(s) from it. Check data/raw-ai-output.md in the instructor repository.`,
      );
      state.diagnostics.push(
        `The AI reply was not complete JSON, so only the ${reply.questions.length} complete ` +
          `question(s) in it were used.`,
      );
    }
    if (reply.malformed.length > 0) {
      // Positions only — the Actions log is readable by the student, so the
      // entries themselves are never quoted.
      const where = `entr${reply.malformed.length === 1 ? 'y' : 'ies'} ${reply.malformed.join(', ')} of ${reply.entries}`;
      core.warning(
        `Dropped ${reply.malformed.length} question(s) from the AI reply that had no question ` +
          `text or no answer (${where} in the reply).`,
      );
      state.diagnostics.push(
        `${reply.malformed.length} question(s) in the AI reply had no question text or no ` +
          `answer and were dropped (${where}).`,
      );
    }
    // Each dropped question is named by its position in the reply and the
    // file and lines it pointed at, so the log alone says whether the model
    // asked about the wrong code or named the wrong lines.
    const { resolved } = reply;
    if (resolved.unresolved.length > 0) {
      const where = describeDropped(resolved.unresolved, reply.entries);
      core.warning(
        `Dropped ${resolved.unresolved.length} question(s) whose snippets named a file the AI ` +
          `was not sent or lines that file does not have (${where}).`,
      );
      state.diagnostics.push(
        `${resolved.unresolved.length} question(s) were dropped because their snippets did not ` +
          `point at the submitted code (${where}).`,
      );
    }
    if (resolved.notStudentWork.length > 0) {
      const where = describeDropped(resolved.notStudentWork, reply.entries);
      core.warning(
        `Dropped ${resolved.notStudentWork.length} question(s) whose snippets showed none of the ` +
          `student's own lines in this submission (${where}).`,
      );
      state.diagnostics.push(
        `${resolved.notStudentWork.length} question(s) were dropped because they showed only ` +
          `code the student did not write in this submission (${where}).`,
      );
    }
    // The cap is the prompt's to enforce: dropping a question here would cut
    // the set short of the count asked for, so an overrun is only reported.
    const aboutStarter = resolved.questions.filter((q) => q.aboutStarter).length;
    if (aboutStarter > state.starterQuestionLimit) {
      core.warning(
        `${aboutStarter} question(s) are about starter code alone, more than the limit of ` +
          `${state.starterQuestionLimit} for starter_code: ask.`,
      );
      state.diagnostics.push(
        `${aboutStarter} question(s) were about starter code alone, more than the limit of ` +
          `${state.starterQuestionLimit}.`,
      );
    }
    const { questions: arranged, surplus } = arrangeQuestions(
      resolved.questions,
      inputs.numQuestions,
    );
    // Spares left over are the expected case, so cutting them is not a
    // warning. A reply longer than the count asked for is: the model did not
    // keep to the prompt.
    if (reply.entries > questionsAsked) {
      core.warning(
        `AI wrote ${reply.entries} questions, more than the ${questionsAsked} it was asked for.`,
      );
    }
    if (surplus > 0) {
      core.info(
        `Cut ${surplus} question(s) that were not needed to reach the ${inputs.numQuestions} requested.`,
      );
    }
    // Numbered once, here, so every copy of the report numbers a question the
    // same way — the student's copy keeps the gaps a withheld question leaves.
    const finalQuestions = numberQuestions(arranged);
    state.starterQuestions = finalQuestions.filter((q) => q.aboutStarter).length;
    // Filed in the instructor's questions.json, in reply order, so a dropped
    // question can be read there rather than only named in a warning.
    const droppedQuestions = [...resolved.unresolved, ...resolved.notStudentWork].sort(
      (a, b) => a.entry - b.entry,
    );

    if (includeDistractors) {
      const short = finalQuestions.filter((q) => q.distractors.length !== 3).length;
      if (short > 0) {
        core.warning(
          `${short} question(s) arrived without exactly three distractors. The quiz workflow ` +
            `withholds any question that has none.`,
        );
      }
    }

    // Only warned about, since the question itself is sound: this measures how
    // well the model keeps to the prompt's rule against citing line numbers.
    const citesLines = findLineReferences(finalQuestions);
    if (citesLines.length > 0) {
      core.warning(
        `${citesLines.length} question(s) name a line number, but the student's report numbers ` +
          `only each snippet's range, not its lines (question(s) ${citesLines.map((q) => q.number).join(', ')}).`,
      );
    }

    // Distractors never reach the student copy; the correct answer only with
    // include_answers.
    let questions;
    // The questions the student's report shows, which its hidden data lists.
    let shownQuestions = finalQuestions;
    // The context summary is shown to the student as the Instructor Note, so
    // it is held to the same leak check as the question text. The instructor
    // copy keeps it either way.
    let studentContextSummary = contextSummary;
    if (inputs.includeAnswers) {
      questions = renderQuestions(finalQuestions, { view: 'answers' });
      state.questionsGenerated = finalQuestions.length;
    } else {
      // Fail-closed: withhold any question whose text carries a correct answer
      // (e.g. the model was injected into echoing it), rather than risk a leak.
      const leaked = new Set(findLeakedAnswers(finalQuestions));
      shownQuestions = finalQuestions.filter((q) => !leaked.has(q));
      questions = renderQuestions(shownQuestions, { view: 'student' });
      state.questionsGenerated = shownQuestions.length;
      state.questionsWithheld = leaked.size;
      if (leaked.size > 0) {
        core.warning(
          `Answer-leak guard: withheld ${leaked.size} question(s) whose question text carries ` +
            `a correct answer — check the submitted code for prompt injection.`,
        );
        questions += `\n\n> [!NOTE]\n> ${leaked.size} question(s) were withheld from this report pending instructor review.`;
      }
      if (contextSummary && carriesAnswer(contextSummary, finalQuestions)) {
        studentContextSummary = '';
        core.warning(
          'Answer-leak guard: left the Instructor Note out of the student report because it ' +
            'carries a correct answer — check the submitted code for prompt injection.',
        );
      }
    }

    // ── Build base report (PDF source — no self-referencing link) ───────────
    const sourceRepo = `${ctx.repo.owner}/${ctx.repo.repo}`;

    const baseReport = formatReport({
      questions,
      files: assessedFiles,
      baseSha,
      headSha,
      provider: inputs.aiProvider,
      model: inputs.aiModel,
      branchName,
      tagName,
      previousTagName: state.previousTagName,
      assignmentContextFiles,
      codebaseContextFiles,
      starterQuestions: state.starterQuestions,
      contextSummary: studentContextSummary,
      studentLogin: submitter,
      sourceRepo,
      questionSet: inputs.questionSet,
    });

    // ── Generate PDF and upload to rolling release ───────────────────────────
    // Named after the repository, which for a Classroom 50 repo already carries
    // the assignment and student, so the asset name never depends on identity.
    // A tag run adds its group, so each milestone keeps its own PDF rather than
    // replacing the last one.
    // A question set adds its mark, so each workflow keeps its own PDF too.
    const setSlug = inputs.questionSet.slug;
    const pdfFilename =
      `grill-my-code-${safeFilePart(ctx.repo.repo)}` +
      `${setSlug ? `.${QUESTION_SET_MARK}${setSlug}` : ''}${tagSlug ? `-${tagSlug}` : ''}.pdf`;
    /** @type {string | null} */
    let pdfUrl = null;
    /** @type {Buffer | null} */
    let pdfBuffer = null;
    try {
      pdfBuffer = await generatePdf(baseReport);
    } catch (err) {
      state.pdfError = err.message;
      core.warning(`PDF generation failed: ${err.message} — issue will post without a PDF link.`);
    }
    if (pdfBuffer) {
      try {
        pdfUrl = await uploadPdfAsset({
          octokit,
          owner: ctx.repo.owner,
          repo: ctx.repo.repo,
          pdfBuffer,
          filename: pdfFilename,
          token: inputs.githubToken,
        });
        core.info(`Assessment PDF uploaded: ${pdfUrl}`);
      } catch (err) {
        state.pdfError = err.message;
        core.warning(`PDF upload failed: ${err.message} — issue will post without a PDF link.`);
      }
    }
    state.pdfUrl = pdfUrl || '';
    core.setOutput('pdf_url', pdfUrl || '');

    // ── Format issue body (base report + PDF link + hidden questions data) ──
    const issueBody = formatReport({
      questions,
      files: assessedFiles,
      baseSha,
      headSha,
      provider: inputs.aiProvider,
      model: inputs.aiModel,
      branchName,
      tagName,
      previousTagName: state.previousTagName,
      assignmentContextFiles,
      codebaseContextFiles,
      starterQuestions: state.starterQuestions,
      contextSummary: studentContextSummary,
      studentLogin: submitter,
      sourceRepo,
      pdfUrl,
      issueQuestions: shownQuestions,
      questionSet: inputs.questionSet,
    });

    core.setOutput('questions', questions);
    core.setOutput('code_before_strip', rawContent);
    core.setOutput('code_after_strip', buildCodeContent(processedFiles));

    // ── Guard: GitHub issue bodies cap at 65 536 characters ──────────────────
    core.info(`Issue body: ${issueBody.length} characters`);
    const safeIssueBody =
      issueBody.length > ISSUE_BODY_LIMIT
        ? issueBody.slice(0, ISSUE_BODY_LIMIT) +
          '\n\n---\n\n> [!WARNING]\n> The assessment was too long to display in full here. ' +
          (pdfUrl
            ? `[Download the complete PDF](${pdfUrl}) for all questions.`
            : 'Re-run with fewer questions to see the full output.')
        : issueBody;

    if (issueBody.length > ISSUE_BODY_LIMIT) {
      state.diagnostics.push(
        `The assessment was too long for a GitHub issue and was truncated there` +
          `${pdfUrl ? ' — the PDF has the complete set' : ''}.`,
      );
      core.warning(
        `Issue body exceeded ${ISSUE_BODY_LIMIT} characters (${issueBody.length}) and was truncated. ` +
          'Consider reducing num_questions or using a shorter instructor_context.',
      );
    }

    // ── Create / update GitHub Issue ─────────────────────────────────────────
    const issueResult = await postIssue({
      octokit,
      ctx,
      report: safeIssueBody,
      branchName,
      tagPattern: state.tagPattern,
      questionSetName: inputs.questionSet.name,
      headSha,
      studentLogin,
    });
    core.setOutput('issue_url', issueResult.url);
    core.setOutput('issue_number', String(issueResult.number));
    state.issueUrl = issueResult.url;
    state.issueNumber = issueResult.number;

    // ── Write to instructor repository ──────────────────────────────────────
    if (!inputs.instructorRepoToken) {
      state.instructorDelivery = 'skipped';
      core.info('instructor_repo_token is not set — skipping instructor repository delivery.');
    } else if (identity.error) {
      // Filing under a guessed name is worse than not filing: it lands under the
      // wrong student or creates a stray instructor repository.
      state.instructorDelivery = 'unresolved';
      core.warning(
        `Instructor repository delivery skipped: ${identity.error}. ` +
          `Delivery needs a repository created by Classroom 50 whose student is still a ` +
          `direct collaborator on it. The student's assessment issue and PDF are unaffected.`,
      );
    } else {
      const instructorOctokit = github.getOctokit(inputs.instructorRepoToken, {
        headers: { 'X-GitHub-Api-Version': GITHUB_API_VERSION },
      });
      const instructorRepoName = assignmentName + INSTRUCTOR_REPO_SUFFIX;
      // Answers and distractors. The quiz is built from the same questions,
      // filed as data/questions.json beside this copy.
      const instructorQuestions = renderQuestions(finalQuestions, { view: 'instructor' });

      // ── Submission record (tag runs only) ─────────────────────────────────
      // Read before the report is built so the instructor copy's header can
      // flag a resubmission. A failed read skips the record, never the delivery.
      /** @type {object | null} */
      let submission = null;
      let resubmissionNote = '';
      if (tagSlug) {
        try {
          const history = await readSubmissionHistory({
            octokit: instructorOctokit,
            owner: ctx.repo.owner,
            instructorRepoName,
            folder: assessmentFolder(submitter, tagSlug, inputs.questionSet.slug),
          });
          const entry = buildSubmissionEntry({
            entries: history.entries,
            trigger: ctx.targeted
              ? TRIGGER_CENTRAL_RUN
              : ctx.eventName === 'push'
                ? TRIGGER_TAG_PUSH
                : TRIGGER_MANUAL_RUN,
            actor: process.env.GITHUB_TRIGGERING_ACTOR || ctx.actor || '',
            studentLogin,
            tagName,
            headSha,
          });
          const summary = summariseSubmissions(history.entries, entry);
          resubmissionNote = submissionNote(summary, state.tagPattern, entry);
          submission = { history, entry };
          state.submissionCount = summary.submissions;
          state.submissionCounted = summary.counted;
          if (summary.counted && summary.submissions >= 2) {
            core.warning(
              `Resubmission: this is the ${ordinal(summary.submissions)} submission under tag ` +
                `group "${state.tagPattern}". The replaced questions are archived in the ` +
                `instructor repository.`,
            );
          }
        } catch (err) {
          core.warning(
            `Could not read the submission record from the instructor repository ` +
              `(${err.message}); this run will not be counted.`,
          );
        }
      }

      const instructorReport = formatReport({
        questions: instructorQuestions,
        files: assessedFiles,
        baseSha,
        headSha,
        provider: inputs.aiProvider,
        model: inputs.aiModel,
        branchName,
        tagName,
        previousTagName: state.previousTagName,
        assignmentContextFiles,
        codebaseContextFiles,
        starterQuestions: state.starterQuestions,
        contextSummary,
        studentLogin: submitter,
        sourceRepo: `${ctx.repo.owner}/${ctx.repo.repo}`,
        submissionNote: resubmissionNote,
        questionSet: inputs.questionSet,
      });
      const rawOutputCopy = formatRawOutput({
        rawOutput: aiOutput,
        baseSha,
        headSha,
        provider: inputs.aiProvider,
        model: inputs.aiModel,
        studentLogin: submitter,
        sourceRepo: `${ctx.repo.owner}/${ctx.repo.repo}`,
        request: {
          numQuestions: inputs.numQuestions,
          questionsAsked,
          questionEmphasis: inputs.questionEmphasis,
          temperature: inputs.aiTemperature,
          reasoningEffort: inputs.aiReasoningEffort,
          promptHash: PROMPT_TEMPLATE_HASH,
          actionRef: process.env.GITHUB_ACTION_REF || null,
        },
        response: aiResponse,
      });
      // Undocumented (log_prompt). Formatting failures are swallowed with the
      // write's, so the input never surfaces in the student-visible log.
      let promptCopy;
      if (inputs.logPrompt) {
        try {
          promptCopy = formatPrompt({
            messages,
            baseSha,
            headSha,
            model: inputs.aiModel,
            studentLogin: submitter,
          });
        } catch {
          promptCopy = undefined;
        }
      }
      try {
        await deliverToInstructorRepo({
          octokit: instructorOctokit,
          owner: ctx.repo.owner,
          instructorRepoName,
          studentLogin: submitter,
          tagGroup: tagSlug,
          questionSet: inputs.questionSet.slug,
          content: instructorReport,
          questions: finalQuestions,
          droppedQuestions,
          headSha,
          rawOutput: rawOutputCopy,
          prompt: promptCopy,
          submission,
        });
        state.instructorDelivery = 'delivered';
      } catch (err) {
        state.instructorDelivery = 'failed';
        state.instructorError = err.message;
        core.error(
          `Failed to write to instructor repository ${ctx.repo.owner}/${instructorRepoName}: ${err.message}`,
        );
      }
    }

    // ── Mark the student repository as assessed ─────────────────────────────
    // Deliberately last. It is the only step that writes to metadata the
    // instructor owns, and the least consequential thing in the run: the
    // student already has their questions by this point, so nothing here is
    // allowed to put that at risk. applyRepoLabels never throws.
    if (inputs.labelRepos && !inputs.instructorRepoToken) {
      core.warning(
        `label_repos is "true" but instructor_repo_token is not configured, so no labels ` +
          `were written. Repository topics and descriptions are out of reach of ` +
          `GITHUB_TOKEN — the permissions key has no administration scope to grant — so ` +
          `the labels ride on the same PAT as instructor delivery.`,
      );
    } else if (inputs.labelRepos) {
      const labels = await applyRepoLabels({
        octokit: github.getOctokit(inputs.instructorRepoToken, {
          headers: { 'X-GitHub-Api-Version': GITHUB_API_VERSION },
        }),
        owner: ctx.repo.owner,
        repo: ctx.repo.repo,
        questionCount: state.questionsGenerated ?? 0,
      });
      state.repoLabelTopic = labels.topic;
      state.repoLabelDescription = labels.description;
      state.repoLabelError = labels.error;
    }
  } catch (err) {
    state.failureMessage = err.message;
    core.setFailed(`Assessment failed: ${err.message}`);
  } finally {
    await writeRunSummary(state);
  }
}

// ─── Run ─────────────────────────────────────────────────────────────────────

run();
