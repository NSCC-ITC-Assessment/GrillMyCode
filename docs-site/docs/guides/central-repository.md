---
sidebar_position: 5.5
sidebar_label: Running from one repository
---

# Running from one central repository

Usually, each student's repository holds its own GrillMyCode workflow, the file that tells GitHub what to run. You can instead keep the workflow in one private repository of your own and run it on any student's repository by typing its name.

Both ways can be used in the same organization, and even on the same assignment.

## Is this for you?

| | In each student repository | In one central repository |
|---|---|---|
| Who starts a run | A student's push or tag, or anyone using the **Run workflow** button | Only you, and others you let into the central repository |
| Where the workflow file is | In every student repository, usually from the template | In one place, where one edit covers everyone |
| Where the API key and token are | In organization secrets that student repositories can use | In the central repository alone |
| What students see in their **Actions** tab | Every run | Nothing |

Choose a central repository when you want to decide when questions appear, when the assignment has already been handed out without a workflow, or when you would rather not share your keys with student repositories. Choose the usual way when questions should appear by themselves after each push.

You start a run for one repository at a time.

## Set it up

1. **Create a repository** in the organization that holds your students' repositories, for example `grillmycode-runs`. Make it **private**.
2. **Check who can see it.** In the organization's **Settings → Member privileges**, look at **Base permissions**. It should be **No permission**. At **Read** or higher, every member of the organization can open this repository and its run logs, students included.
3. **Create an access token**, if you don't have one, by following [Create an access token](instructor-setup.md#create-an-access-token). Its owner must have access to every student repository, as an organization owner has.
4. **Save two secrets in the central repository.** Go to its **Settings → Secrets and variables → Actions** and select **New repository secret**. Save the token as `INSTRUCTOR_REPO_TOKEN` and your [OpenRouter key](../getting-started/openrouter-key.md) as `OPENROUTER_API_KEY`.
5. **Add a workflow file for the assignment.** Copy it from the [Run from one central repository](../example-workflows/13-central-repository.md) recipe and give it the assignment's name.

If the assignment's template already holds a GrillMyCode workflow, it goes on running in student repositories. Remove it from the template, and from repositories already created, if you want only your own runs.

## Run it

1. Open the central repository and go to the **Actions** tab.
2. Select the assignment's workflow in the list on the left, then **Run workflow**.
3. Type the student repository's name, such as `cs-principles-lab-3-jsmith`, without the organization's name.
4. To assess a branch or a tag, type its name too. Left empty, the run assesses the default branch.
5. Select the green **Run workflow** button.

The run's summary names the student repository and links to the issue.

If the name is wrong, or the token can't reach the repository, the run stops with a message that says what to fix. Nothing is posted and the AI isn't called.

## What's different for students

The issue and the PDF are the same, in the same places. The issue shows you, as the token's owner, as its author. If you would rather it didn't, create the token from a separate GitHub account with the same access.

Tell students when to expect questions: pushing their work, or a tag, doesn't start a run.

## Good to know

- **The token is powerful.** Anyone who can write to the central repository can use it. Give write access only to people who may start runs.
- **Trial it first.** Run it on a repository with your own solution before the class's, to check the questions and the cost.
- **Resubmissions are still tracked** for submission tags: running again after a student has moved the tag counts as a new submission, and running again on the same commit doesn't.

---

**Go deeper:** [Runs on another repository](../reference/triggers.md#runs-on-another-repository): what is checked, and how a run differs · [Tokens, secrets and permissions](../reference/permissions.md) · Recipe: [Run from one central repository](../example-workflows/13-central-repository.md)
