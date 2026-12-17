---
sidebar_position: 9
sidebar_label: Tokens, secrets and permissions
---

# Tokens, secrets and permissions

A GrillMyCode workflow uses up to three credentials:

| Input | Usual secret | Required | Used for |
|---|---|---|---|
| `github_token` | The built-in `GITHUB_TOKEN` | Yes (it's the default) | The assessment issue, the PDF release, and reading repository metadata |
| `api_key` | `OPENROUTER_API_KEY` | Yes | Generating questions through OpenRouter |
| `instructor_repo_token` | `INSTRUCTOR_REPO_TOKEN` | No | The instructor repository and repository labels |

All three are registered as secrets with the Actions runner before use, so they are masked in logs. Never expose any of them as a [manual-run form field](triggers.md#settings-to-keep-out-of-the-form).

## `github_token` and the `permissions` block

The workflow's built-in token needs two permissions, the same for every configuration, because the issue and the PDF are always delivered:

| Permission | Why |
|---|---|
| `contents: write` | Create and update the `gmc-assessments` release and its PDF asset |
| `issues: write` | Create and update the assessment issue |

Add this block to the `generate-questions` job. The Workflow Wizard and every recipe include it.

```yaml
permissions:
  contents: write  # gmc-assessments release + PDF asset
  issues: write    # assessment issue
```

`github_token` is not used to generate questions, and OpenRouter can't be reached with it.

### A token for another repository

A workflow that assesses [another repository](triggers.md#runs-on-another-repository) can't use the built-in token, which reaches only the repository the workflow runs in. Give `github_token` the same personal access token as [`instructor_repo_token`](#instructor_repo_token), and give `actions/checkout` that token too. The job itself then needs no permissions, so it can set `permissions: {}`.

- The token's owner needs write access to every student repository, as an organization owner has.
- A classic token needs nothing more than the two scopes below. A fine-grained one also needs **Issues: Read and Write**, and access to the student repositories.
- Save it as a secret of the central repository rather than the organization. If no workflow in a student repository uses it, no student repository then needs access to it.

## `api_key`

Your OpenRouter API key. The action fails immediately with a setup message if it is empty. Create one at [openrouter.ai/keys](https://openrouter.ai/keys) and store it as an **organization** secret, so every student repository can use it; see [Get started](../getting-started/openrouter-key.md). Every repository shares the key, so rate limits and spending are pooled across the class.

## `instructor_repo_token`

Optional. A personal access token (PAT) used for the [instructor repository](instructor-repository.md) and the [repository labels](repository-labels.md). The instructor repository works only in Classroom 50 assignment repositories. It is never passed to the student-facing steps, and the workflow's `GITHUB_TOKEN` is never given access to the instructor repository. That separation is what keeps the answer key out of reach of anyone who can read the student's repository or its logs.

The token must belong to an account that can create repositories in the organization: an organization owner, or a member if the organization allows members to create repositories. Store it as the organization secret `INSTRUCTOR_REPO_TOKEN`.

When it is empty or not set, instructor delivery is skipped, and the model is asked for correct answers only, without multiple-choice distractors.

### Classic PAT (recommended — simplest option)

Select the **`repo`** scope (creating private organization repositories and writing their contents) and the **`workflow`** scope (committing the quiz workflow into the instructor repository and keeping it up to date). Step by step: [Create an access token](../guides/instructor-setup.md#create-an-access-token).

### Fine-grained PAT (more restrictive)

1. Go to **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. Click **Generate new token**.
3. Set **Resource owner** to your organization.
4. Under **Organization permissions**, grant **Administration: Read and Write** (required to create new repositories).
5. Under **Repository permissions**, grant **Contents: Read and Write** (required to write assessment files) and **Workflows: Read and Write** (required to commit GitHub Actions workflow files into the instructor repository, and to keep them up to date afterwards).
6. Click **Generate token** and copy the value.

:::note
Fine-grained tokens require the organization to allow them. Check **Org → Settings → Personal access tokens → Allow access via fine-grained personal access tokens**.
:::

