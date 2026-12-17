---
sidebar_position: 4.4
sidebar_label: Run from one central repository
---

# Run from one central repository

**Use this when** you want to keep the workflow in a repository of your own and start each run yourself, by naming the student's repository. Student repositories need no workflow file and no secrets.

Create a **private** repository in the organization that holds your students' repositories, and save `INSTRUCTOR_REPO_TOKEN` and `OPENROUTER_API_KEY` as secrets in it. [Running from one central repository](../guides/central-repository.md) has the steps. Then add one file like this for each assignment:

```yaml title=".github/workflows/lab-3.yml"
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

# A new run cancels one still in progress for the same repository and ref.
concurrency:
  group: grillmycode-${{ github.workflow }}-${{ inputs.repository }}-${{ inputs.ref }}
  cancel-in-progress: true

# INSTRUCTOR_REPO_TOKEN does all the work, so the built-in token gets nothing.
permissions: {}

jobs:
  generate-questions:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v6
        with:
          # The same repository and ref as GrillMyCode is given below.
          repository: ${{ github.repository_owner }}/${{ inputs.repository }}
          ref: ${{ inputs.ref }}
          token: ${{ secrets.INSTRUCTOR_REPO_TOKEN }}
          fetch-depth: 0 # full history required for diff resolution
          persist-credentials: false

      - uses: NSCC-ITC-Assessment/GrillMyCode@v0
        with:
          target_repository: ${{ github.repository_owner }}/${{ inputs.repository }}
          target_ref: ${{ inputs.ref }}
          github_token: ${{ secrets.INSTRUCTOR_REPO_TOKEN }}
          instructor_repo_token: ${{ secrets.INSTRUCTOR_REPO_TOKEN }}
          api_key: ${{ secrets.OPENROUTER_API_KEY }}
          # The name above is this workflow's set of questions.
          question_set: ${{ github.workflow }}
```

## Change these

- **`name:`** and the file name, one per assignment.
- Add any other setting under `with:`, as in a student repository's workflow.
- To assess submission tags, add `submission_tags` with the assignment's tag names, then type the tag in the form's second field.

## Good to know

- Start a run from the central repository's **Actions** tab, or with `gh workflow run lab-3.yml -f repository=cs-principles-lab-3-jsmith`.
- Students' pushes and tags start nothing.
- The issue, PDF and answer key land where a run in the student's repository puts them. The issue is opened by the token's owner.
- Anyone who can write to the central repository can use its token. Keep students out of it: its run logs also name them.

## Related

[Running from one central repository](../guides/central-repository.md) · [Runs on another repository](../reference/triggers.md#runs-on-another-repository) · [Private answer key](1-instructor-repo.md)
