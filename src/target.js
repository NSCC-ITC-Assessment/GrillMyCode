/**
 * Target Repository
 *
 * Works out which repository a run assesses. That is the repository the
 * workflow runs in, as the GitHub Actions event describes it, unless
 * target_repository names another: the instructor then runs the workflow in a
 * repository of their own, which checks out the student's and points this
 * action at it.
 *
 * A run on a target gets a context of the same shape as the event's, so the
 * rest of the code asks one object which repository, ref and commit it is
 * working on. The event's own never stands in for a missing part of it: it
 * describes the instructor's repository, and one student's questions would be
 * filed in the wrong place.
 *
 * Everything the target says is checked before any work is done, and above all
 * before the AI is called, because each mismatch would either file a student's
 * questions in another's repository or be paid for and then not delivered.
 */

import * as core from '@actions/core';
import { GIT_SHA_SHORT_LENGTH } from './constants.js';
import { originUrl, resolveCommit } from './git.js';

/**
 * What the run is working on: the GitHub Actions context, or the same parts of
 * it for a target repository, with `targeted` set.
 *
 * @typedef {typeof import('@actions/github').context & { targeted?: boolean }} RunContext
 */

/**
 * The event name of a run on a target. Whatever event started the instructor's
 * workflow says nothing about the student's repository, so it is never read as
 * a push or a tag there.
 */
const TARGET_EVENT = 'target_repository';

/**
 * The context of the repository this run assesses. Without target_repository
 * that is `ctx` itself, untouched.
 *
 * @param {RunContext} ctx
 * @param {ReturnType<typeof import('@actions/github').getOctokit>} octokit
 * @param {import('./inputs.js').Inputs} inputs
 * @returns {Promise<RunContext>}
 */
export async function resolveRunContext(ctx, octokit, inputs) {
  if (!inputs.targetRepository) return ctx;

  const { repo, defaultBranch } = await readTarget(ctx, octokit, inputs);
  assertCheckedOut(inputs.targetRepository, `${repo.owner}/${repo.repo}`);
  const { ref, sha } = resolveTargetRef(inputs.targetRef, defaultBranch);
  core.info(
    `Assessing ${repo.owner}/${repo.repo} at ${ref} (${sha.substring(0, GIT_SHA_SHORT_LENGTH)}), ` +
      `named by target_repository.`,
  );

  // The parts of the context this action reads, and no others.
  return /** @type {RunContext} */ (
    /** @type {unknown} */ ({
      targeted: true,
      repo,
      eventName: TARGET_EVENT,
      ref,
      sha,
      actor: ctx.actor,
      payload: { repository: { default_branch: defaultBranch } },
    })
  );
}

/**
 * Reads the target from the API, and checks that the run can deliver to it.
 * The name GitHub gives back is the one used from here on, so a renamed
 * repository, or a name typed in another letter case, is filed under its own.
 */
async function readTarget(ctx, octokit, inputs) {
  const named = inputs.targetRepository;
  const [owner, repo] = named.split('/');
  let data;
  try {
    ({ data } = await octokit.rest.repos.get({ owner, repo }));
  } catch (err) {
    if (err.status === 401) {
      throw new Error(
        `GitHub rejected github_token, so "${named}" cannot be read. The token may have ` +
          `expired: create a new one and update the secret it is saved in.`,
        { cause: err },
      );
    }
    throw new Error(
      `target_repository "${named}" cannot be read (${err.message}). Check the name, and that ` +
        `github_token is a token with access to it, such as the one in INSTRUCTOR_REPO_TOKEN: ` +
        `the built-in GITHUB_TOKEN reaches only the repository the workflow runs in.`,
      { cause: err },
    );
  }

  const [targetOwner, targetName] = data.full_name.split('/');
  if (targetOwner.toLowerCase() !== ctx.repo.owner.toLowerCase()) {
    throw new Error(
      `target_repository "${data.full_name}" does not belong to ${ctx.repo.owner}, which owns the ` +
        `repository this workflow runs in. Run the workflow from a repository in ${targetOwner}: ` +
        `the answer key is filed there.`,
    );
  }
  if (targetName.toLowerCase() === ctx.repo.repo.toLowerCase()) {
    throw new Error(
      `target_repository is "${data.full_name}", the repository this workflow runs in. Name a ` +
        `student's repository, or leave target_repository out to assess this one.`,
    );
  }
  // A preview writes nothing, so reading is all it needs.
  if (!inputs.previewOnly && data.archived) {
    throw new Error(
      `target_repository "${data.full_name}" is archived, so no issue can be posted there. ` +
        `Unarchive it first.`,
    );
  }
  if (!inputs.previewOnly && data.permissions?.push === false) {
    throw new Error(
      `github_token can read target_repository "${data.full_name}" but not write to it, so the ` +
        `questions could not be posted there. Use a token with write access, such as the one in ` +
        `INSTRUCTOR_REPO_TOKEN.`,
    );
  }
  return { repo: { owner: targetOwner, repo: targetName }, defaultBranch: data.default_branch };
}

/**
 * The `owner/name` at the end of a git remote's URL, in lower case, or ''.
 * Takes the https, ssh and scp-like forms.
 *
 * @param {string} url
 */
export function repositoryOfUrl(url) {
  const match = url
    .trim()
    .replace(/\/$/, '')
    .replace(/\.git$/i, '')
    .match(/[/:]([^/:]+\/[^/:]+)$/);
  return match ? match[1].toLowerCase() : '';
}

/**
 * Throws unless the workspace holds a checkout of the target, under the name
 * given or the one GitHub gives it.
 */
function assertCheckedOut(named, fullName) {
  const url = originUrl();
  const fix =
    `Give actions/checkout the same repository as target_repository, as its "repository" ` +
    `setting, and leave out "path".`;
  if (!url) {
    throw new Error(`The workspace holds no checkout of target_repository "${named}". ${fix}`);
  }
  const found = repositoryOfUrl(url);
  if (found !== named.toLowerCase() && found !== fullName.toLowerCase()) {
    throw new Error(
      `target_repository is "${named}", but the checkout in the workspace is of ` +
        `"${found || 'another repository'}". ${fix}`,
    );
  }
}

/**
 * The full ref target_ref names, and the commit checked out, which must be the
 * one it points at. A branch is looked for before a tag of the same name, as
 * actions/checkout does, so the two agree on what a short name means; a full
 * ref, such as refs/tags/phase1, says which.
 *
 * @param {string} targetRef
 * @param {string} defaultBranch
 */
function resolveTargetRef(targetRef, defaultBranch) {
  const wanted = targetRef || `refs/heads/${defaultBranch}`;
  const full = wanted.match(/^refs\/(heads|tags)\/(.+)$/);
  const candidates = full
    ? [{ kind: full[1], name: full[2] }]
    : ['heads', 'tags'].map((kind) => ({ kind, name: wanted }));

  for (const { kind, name } of candidates) {
    const commit = resolveCommit(
      kind === 'heads' ? `refs/remotes/origin/${name}` : `refs/tags/${name}`,
    );
    if (!commit) continue;
    const sha = resolveCommit('HEAD');
    if (sha !== commit) {
      throw new Error(
        `The checkout is at ${sha.substring(0, GIT_SHA_SHORT_LENGTH)}, but ` +
          `${targetRef ? `target_ref "${targetRef}"` : `the default branch (${defaultBranch})`} is at ` +
          `${commit.substring(0, GIT_SHA_SHORT_LENGTH)}. Give actions/checkout the same "ref" as ` +
          `target_ref.`,
      );
    }
    return { ref: `refs/${kind}/${name}`, sha };
  }

  throw new Error(
    targetRef
      ? `target_ref "${targetRef}" is not a branch or tag in the checkout. Check the name, that ` +
          `the student has pushed it, and that actions/checkout sets fetch-depth: 0. To assess one ` +
          `commit, use head_sha.`
      : `The default branch (${defaultBranch}) is not in the checkout. Set fetch-depth: 0 on ` +
          `actions/checkout so every branch is fetched.`,
  );
}
