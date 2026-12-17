# Changelog

What changed in each version of GrillMyCode Companion. A version marked pre-release is installed only if you ask VS Code for pre-release versions.

## 0.12.0, 2026-12-17

- The workflow help knows the action's `target_repository` and `target_ref` inputs, which let a workflow in your own repository assess a student's. It describes and completes them, and does not report them as unknown.
- The Workflow Wizard's exclude lists have updated patterns. `.rspec-local` and Haskell's profiling build files are among the excluded files; `.rspec` and `dkms.conf` are not.
- The Workflow Wizard uses minimatch 11.0.13, which fixes how brackets inside brace patterns are matched.

## 0.10.2, 2026-12-07

- The Workflow Wizard's exclude lists and file preview have updated patterns and file types. `.Trash` folders are among the excluded files, Dart's `.packages` is not, and the preview recognizes more languages.
- The Workflow Wizard uses minimatch 11.0.10, which fixes a security issue, to match file patterns.

## 0.10.1, 2026-11-30

- The Workflow Wizard's exclude lists and file preview have updated patterns and file types. `firebase.json` is not among the excluded files, `_CPack_Packages` folders and SQLite `-wal` and `-shm` files are, and the preview recognizes more languages.

## 0.10.0, 2026-11-20

- A tag range may leave out its first tag, as in `..phase2`, to assess all the work up to that tag. The Workflow Wizard's **From tag** is optional, and the workflow checks accept the range.
- The Workflow Wizard uses minimatch 11, which fixes a security issue, to match file patterns.

## 0.8.0, 2026-11-03

- The Workflow Wizard can assess only the work between two tags, such as `phase1` and `phase2`, whatever starts the run. Choose **Assess only the work between two tags** on the **Push, PR Merge, or Manual** or **Manual only** trigger, and fill in **From tag** and, if you want one, **To tag**.
- The workflow checks underline a `tag_range` the action rejects. They warn when a range ends at a tag and `submission_tags` lists other tags, since a run started by one of those fails, and note that `tag_diff_base` has no effect alongside `tag_range`.

## 0.6.0, 2026-10-23

- Reads the questions of a question set: a workflow whose name keeps its questions apart from another workflow's. **Choose Which Questions to Show** lists each set by its name, such as **Lab 3 · main**, and the instructor view reads that set's answer key.
- The workflow checks underline a `question_set`, or a workflow name, that the action can't file questions under, and warn when two workflow files in a repository share a question set.
- The Workflow Wizard creates the workflow file under a name of its own for each question set, such as `grill-my-code-lab-3.yml`, so a second set never replaces the first set's file.

## 0.4.4, 2026-10-10

- Looks for new questions by itself, about once a minute while you are working in VS Code. Your first set appears in the list as soon as it is found, and a notification says so. Before, nothing appeared until you selected **Refresh Questions**.
- When a newer set replaces the questions in the list, a notification, a note above the list and a badge on the GrillMyCode icon say so. The list changes when you select **Show New Questions** or **Refresh Questions**, and not before.

## 0.4.3, 2026-10-10

- A question that shows code from several files now opens each file in a tab of its own, with its lines highlighted and the first file in front. Before, it opened the first file alone.
- The tabs opened for a question close when you open another question. A tab is left open if it was open already, if you have pinned it, or if you have edited its file.

## 0.4.2, 2026-10-10

- Adds **Next Question** and **Previous Question**, which open each question in turn at its code, in the order of the list. Both are at the top of the Questions list and in the Command Palette. Neither has a keyboard shortcut unless you give it one.

## 0.4.1, 2026-10-10

- Fixes **Use the open folder**, on the Workflow Wizard's **Files** step, taking a very long time on a folder with thousands of files. It was slowest where the folder is on another machine, as in a codespace.
- The Wizard's file preview no longer reads the files Git ignores, such as build output. They are never committed, so a run never sees them, and the preview says when it has left them out. A folder that is not in a Git repository is read in full, as before.

## 0.4.0, 2026-10-10

The first version every install updates to since 0.2.2. It includes everything the 0.3 pre-releases added, listed under them below: the instructor view, and the checks on a workflow file. New in this version:

- Adds the command **GrillMyCode: Open Workflow Wizard**, which opens GrillMyCode's Workflow Wizard in an editor tab. It is the Wizard from the docs site, with the same steps.
- In the editor, the Wizard's **Files** step can try your patterns on the folder that is open, and its last step creates the workflow file in that folder. It asks before replacing one that is there.

## 0.3.1 (pre-release), 2026-10-09

- Checks the GrillMyCode step of a workflow file as you type. A value the action would reject or ignore is underlined, as are a missing API key, a key written into the file, and inputs that do not fit together, such as submission tags that differ from the tags the workflow runs on.
- Offers the values of an input that has a fixed set. Where the GitHub Actions extension is not installed, it also offers the inputs a step can set and describes each one.
- Adds the setting **Workflow Help: Enabled**, which switches both off.
- Fixes the GrillMyCode view saying no folder was a clone of a GitHub repository when a file was edited in the moment the repository was being found. It stayed that way until **Refresh Questions** was selected.

## 0.3.0 (pre-release), 2026-10-04

- Adds an instructor view. An account that can read an assignment's private answer key sees each question's answer under it, beside the student's code. **Show Student View** and **Show Instructor View** switch between the two. Students see no change.

## 0.2.2, 2026-10-04

- Adds a walkthrough, **Get Started with GrillMyCode Companion**, that VS Code opens when the extension is installed. It covers opening the assignment's folder, signing in to GitHub, where the questions come from, and going from a question to its code.

## 0.2.1, 2026-10-04

- Reads the hidden data that newer versions of GrillMyCode put in the questions issue, so a question opens at the right file and lines whatever the file is called. Issues posted before that are read as they were.
- When the questions were written by a version of GrillMyCode newer than the extension can read, the GrillMyCode view asks you to update the extension, in place of showing questions it might get wrong.

## 0.2.0, 2026-10-03

The first version every install updates to since 0.1.0.

- In a folder open in Restricted Mode, the GrillMyCode view now says that the folder has to be trusted, and links to where you do that. Before, the extension was switched off there and its icon was missing.
- Includes the new name from 0.1.2, GrillMyCode Companion.

## 0.1.2 (pre-release), 2026-10-03

- Renamed to **GrillMyCode Companion**. The view in the Activity Bar and the commands are still called GrillMyCode.

## 0.1.1 (pre-release), 2026-10-03

- No change to what the extension does. Published as a pre-release.

## 0.1.0, 2026-10-03

The first published version.

- Lists the questions GrillMyCode wrote for the repository you have open, grouped by file.
- Opens a question's file and highlights the lines it asks about.
- Shows the selected question in full, with the code as it was when the question was written.
- Warns you when the code has changed since the questions were written.
- Lets you choose which questions to show when the repository has more than one set.
