# Central runner: plan

> **Recorded:** 2026-12-17 (`9ed3046`).
> **Status:** C1 is written and tested locally. It needs the trial runs on GitHub before release.

Run GrillMyCode from one private repository the instructor owns, against any
student repository in the organization. This is an addition: per-repository
workflows, their triggers and their settings stay as they are. An assignment run
centrally needs no workflow or secrets in its student repositories.

---

## Phases at a glance

| Phase | What it adds                                                                                                         | Needs first | Status      |
| ----- | -------------------------------------------------------------------------------------------------------------------- | ----------- | ----------- |
| C1    | **Manual run on one named repository (mandatory).** The action can assess a repository other than the one it runs in | Nothing     | Trial runs  |
| C2    | Manual run on several repositories or a whole assignment, and a scheduled run, skipping unchanged work               | C1          | Not started |
| C3    | Central mode in the Workflow Wizard                                                                                  | C1, C2      | Not started |

Each phase ships with its own documentation and recipe, as `AGENTS.md` requires.

| Phase | Done when                                                                                                                                      |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| C1    | An instructor types a repository name on the form, and the issue, PDF, answer key and labels land where a run inside that repository puts them |
| C2    | One click assesses every `lab-3` repository, and a second click straight after makes no AI calls                                               |
| C3    | The Wizard writes a central workflow that runs without hand edits                                                                              |

## Decisions

| Question                     | Decision (2026-12-17)                                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| What starts a run?           | The instructor. Naming one repository by hand is mandatory; the other instructor-controlled ways below are supported too              |
| Can students start one?      | No, and that is intended. Pushes and tags start nothing, so the webhook service considered earlier is dropped                         |
| Who owns the repository?     | The instructor or organization owner. It sits in the same organization as the student repositories                                    |
| What credential does it use? | `INSTRUCTOR_REPO_TOKEN`, the token instructor delivery already uses, for student repositories too. No GitHub App                      |
| Does this replace anything?  | No. With the new inputs unset, the action behaves as it does now. See [Protecting existing workflows](#protecting-existing-workflows) |

## Ways to start a run

| Way                               | Phase | How                                                              |
| --------------------------------- | ----- | ---------------------------------------------------------------- |
| One repository, by hand           | C1    | **Run workflow** form, `repository` field                        |
| One repository, from a script     | C1    | `gh workflow run`, with the same field. Comes free with the form |
| Several named repositories        | C2    | The same field, comma-separated                                  |
| A whole assignment, by hand       | C2    | `scope: whole assignment` on the form                            |
| A whole assignment, at a set time | C2    | `schedule:` in the workflow                                      |
| A student's push or tag           | None  | Left out on purpose                                              |

## How a run works

```mermaid
flowchart LR
  start["Instructor: form, script or schedule"] --> find["Find repositories (C2)"]
  find --> checkout["Check out the student repository"]
  checkout --> gmc["GrillMyCode"]
  gmc --> student["Student repository: issue and PDF"]
  gmc --> key["Instructor repository: answer key"]
```

C1 starts at the checkout, with the repository typed on the form.
`INSTRUCTOR_REPO_TOKEN` does the checkout and all the writing.

---

## C1: one named repository

### New inputs

| Input               | Value                                                 | Default                                    |
| ------------------- | ----------------------------------------------------- | ------------------------------------------ |
| `target_repository` | `owner/name` of the student repository                | Empty: the repository the workflow runs in |
| `target_ref`        | A branch or tag name there. Needs `target_repository` | Empty: the target's default branch         |

### Code changes

Done. `src/target.js` builds one target context: owner, repository, ref, default
branch and head commit. `src/main.js` uses it as `ctx`. With `target_repository`
unset, `ctx` is GitHub's own context, untouched.

| Where                                           | Reads today                                   | Change                                                    |
| ----------------------------------------------- | --------------------------------------------- | --------------------------------------------------------- |
| `main.js`, `ctx.repo` throughout                | The running repository                        | The target's                                              |
| `context.js`, `resolveSHAs`                     | `ctx.sha`, `payload.after`                    | `HEAD` of the checkout                                    |
| `context.js`, `resolveBranch`, `resolveTagName` | `GITHUB_REF`, ahead of `ctx.ref`              | The target ref. Overriding `ctx.ref` alone would not work |
| `context.js`, `resolveDefaultBranch`            | The event payload                             | The target's, from the API                                |
| `main.js`, `tagMoved`                           | `payload.before`                              | Always false: no push started the run                     |
| `submission-history.js`, `isCountedSubmission`  | A manual run counts if the student started it | See [Resubmissions](#resubmissions)                       |
| Run summary                                     | Names no repository in its heading            | Name the target and link to it                            |

`git.js`, the file rules, the prompt and the report format need no change. The
issue keeps its layout, so both editor extensions should read it as they do now.

### Protecting existing workflows

Workflows on `@v0` pick up each release on their own, so a mistake in the shared
code would reach classes already running.

| Order | Safeguard                                                                                                               |
| ----- | ----------------------------------------------------------------------------------------------------------------------- |
| 1     | Before any change, add tests that record what push, tag and manual runs resolve to now. Done: `test/action-run.test.js` |
| 2     | The target is used only when `target_repository` is set. Done: those tests and the existing ones pass unchanged         |
| 3     | Before release, try one real per-repository workflow and one central run                                                |

Both kinds can run on one student repository if the workflows have different
names. With the same name and branch they share an issue, and the latest run
replaces the other's questions.

### Checks before any work

| Check                                                    | Why                                                                   |
| -------------------------------------------------------- | --------------------------------------------------------------------- |
| The token can read the target                            | `github_token` defaults to the central repository's own, which cannot |
| The checkout's `origin` is the target                    | A mismatch would file one student's questions in another's repository |
| The checkout's `HEAD` is the commit `target_ref` names   | Same, for a branch or tag                                             |
| The target has the same owner as the running repository  | The answer key is filed under the target's owner                      |
| The target is not the repository the workflow runs in    | It has nothing of a student's to assess                               |
| The token can write to the target, and it isn't archived | Delivery would fail after the AI was paid for. Skipped on a preview   |

Each failure stops the run before the AI is called, with a message that names
the fix. Done: `test/central-run.test.js`.

### Resubmissions

Today a tag push counts as a submission and an instructor's manual run does not.
Every central run is the instructor's, so none on a student's own repository
would count. Central runs get a rule of their own; the current rule stays for
all others.

| Central run on a tag                                       | Counted |
| ---------------------------------------------------------- | ------- |
| First run for that tag group                               | Yes     |
| The tag is on a different commit from the last counted row | Yes     |
| Same commit as the last counted row                        | No      |

The log has a third trigger label, `central run`, and a sentence about it in its
closing note, written only when the log holds such a run. Comparing with the last
_counted_ row means an uncounted manual run never hides a first submission.

### Draft workflow

One file per assignment, in the central repository. It needs a release with the
new inputs.

```yaml
name: Lab 3

on:
  workflow_dispatch:
    inputs:
      repository:
        description: 'Student repository to assess, without the organization name'
        required: true
      ref:
        description: 'Branch or tag to assess (empty: the default branch)'
        required: false
        default: ''

concurrency:
  group: grillmycode-${{ github.workflow }}-${{ inputs.repository }}-${{ inputs.ref }}
  cancel-in-progress: true

# INSTRUCTOR_REPO_TOKEN does all the work.
permissions: {}

jobs:
  generate-questions:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v6
        with:
          repository: ${{ github.repository_owner }}/${{ inputs.repository }}
          ref: ${{ inputs.ref }}
          token: ${{ secrets.INSTRUCTOR_REPO_TOKEN }}
          fetch-depth: 0
          persist-credentials: false

      - uses: NSCC-ITC-Assessment/GrillMyCode@v0
        with:
          target_repository: ${{ github.repository_owner }}/${{ inputs.repository }}
          target_ref: ${{ inputs.ref }}
          github_token: ${{ secrets.INSTRUCTOR_REPO_TOKEN }}
          instructor_repo_token: ${{ secrets.INSTRUCTOR_REPO_TOKEN }}
          api_key: ${{ secrets.OPENROUTER_API_KEY }}
          question_set: ${{ github.workflow }}
```

---

## C2: several repositories, or a whole assignment

| Piece      | Plan                                                                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Finding    | A companion action in this repository, using the same image. Takes an assignment (`cs-principles-lab-3`) or a list of names, and outputs JSON for a matrix                          |
| Matching   | `matchSubmissionIdentity`, not a name prefix: the prefix `cs-principles-lab-3-` also matches `cs-principles-lab-3-extra-jsmith`                                                     |
| Left out   | Instructor repositories, archived repositories and names that match no student. The last are listed in the summary, so a missing student is noticed                                 |
| Skipping   | Compares the ref's commit with `headSha` in the open issue's `gmc:questions` comment, for the same question set and group. On for whole-assignment runs, off for named repositories |
| Forcing    | A `force` field, for when the settings changed and the code did not                                                                                                                 |
| Matrix     | One job per repository, `fail-fast: false`, so one student's failure does not stop the rest                                                                                         |
| Limits     | GitHub allows 256 matrix jobs per run. `max-parallel` starts at 5, to spare OpenRouter's rate limit and writes to the shared instructor repository                                  |
| Cost guard | `scope` defaults to one repository, so an empty field never assesses the class                                                                                                      |
| Schedule   | Cron has no year, so a deadline run repeats next year unless removed. GitHub may delay a scheduled run, so it can pick up pushes made after the deadline                            |

## C3: Workflow Wizard

| Step              | Change                                                                                                                                    |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| New choice        | Where the workflow runs: in each student repository (default), or from one central repository                                             |
| Trigger           | In central mode: one repository, whole assignment, schedule. Push and tag triggers are hidden there, and unchanged in per-repository mode |
| Manual runs       | More settings are safe on the form, `base_sha` and `head_sha` among them, since only instructors can run it                               |
| Delivery          | The token is required, since it also reaches the student repositories                                                                     |
| Review            | Setup list for the central repository and its two secrets                                                                                 |
| `generateYaml.js` | The central layout: checkout, target inputs, matrix. Per-repository output stays the same, byte for byte                                  |

---

## What an instructor sets up

| Step | What                                                                                                                                                                  |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Create a **private** repository in the organization that holds the student repositories, with write access only for people who may start runs                         |
| 2    | Check the organization's base permissions. At **Read** or higher, every member can open this repository and its logs, students included                               |
| 3    | Save `INSTRUCTOR_REPO_TOKEN` and `OPENROUTER_API_KEY` as secrets **in that repository**                                                                               |
| 4    | Commit one workflow per assignment to the default branch                                                                                                              |
| 5    | Only for an assignment being moved over: remove the GrillMyCode workflow from its template and student repositories. Left in place, it still runs on its own triggers |

Organization secrets stay while any per-repository workflow uses them.

### The token

| Kind                  | Needs                                                      |
| --------------------- | ---------------------------------------------------------- |
| Classic (recommended) | `repo` and `workflow`, as the docs already say             |
| Fine-grained          | What the docs already say, plus **Issues: Read and Write** |

Its owner needs access to every student repository, as an organization owner has.

| Trade-off                                                             | Answer                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Issues appear under the owner's name, and may send them notifications | A separate GitHub account for GrillMyCode, with the same access  |
| It can expire, and runs then fail                                     | The check that the token can read the target says so plainly     |
| It reaches everything its owner can                                   | Keep it in the central repository, and limit who can write there |

## Security and privacy

| Point              | Effect                                                                                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Secrets            | Better for assignments run centrally: an organization secret is available to a workflow in a student repository, which a student with write access can edit      |
| The token          | Anyone with write access to the central repository can use it, for anything its owner can reach                                                                  |
| Logs and summaries | Name every student assessed, and the action's outputs hold their code. The repository must be private                                                            |
| Student code       | Read, never run. The checkout keeps no credentials                                                                                                               |
| Assignment brief   | Could live in the central repository, where students cannot edit it. `assignment_context` reads the workspace, so a second checkout into a subfolder should work |

## What students notice in a central run

| Today                                 | Central                                      |
| ------------------------------------- | -------------------------------------------- |
| Runs show in their Actions tab        | Nothing there                                |
| Questions follow each push or tag     | Questions arrive when the instructor runs it |
| The issue is by `github-actions[bot]` | The issue is by the token's owner            |

## To test early in C1

| Question                                                                                      | If not                                   |
| --------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Can the token pin an issue?                                                                   | The action already warns and carries on  |
| Can it update an issue that `github-actions[bot]` opened, for a class that switches mid-term? | Needs a fix, or a documented fresh start |

## Files each phase touches

| Phase | Code                                                                                                                                                                                          | Docs                                                                                                                                 |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| C1    | `action.yml`, `src/inputs.js`, `src/target.js`, `src/main.js`, `src/context.js`, `src/submission-history.js`, `RULES` in `scripts/build-extension-action-inputs.js`, Wizard `DEFAULTS`, tests | `README.md`, `all-inputs.md`, recipe 13, a setup guide, `permissions.md`, `triggers.md`, `inputs-outputs.md`, `what-students-see.md` |
| C2    | The companion action and its tests                                                                                                                                                            | The recipe's whole-assignment version, `running-manually.md`                                                                         |
| C3    | `_workflow-wizard/`, `plan-workflowWizard.prompt.md`, extension Wizard tests                                                                                                                  | `build-your-workflow.md`, the slide deck                                                                                             |

## Open questions

| Question                                                      | Suggestion                                                                    |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Mention a GitHub App as an alternative?                       | A short note at most. The action accepts any token, so it needs no code       |
| Should a scheduled run ignore work pushed after the deadline? | Not at first. Commit dates can be forged; a submission tag has the same limit |
