---
sidebar_label: Release Notes
sidebar_position: 99
toc_max_heading_level: 2
---

# Release Notes
## v0.35.0 — 2026-12-17

### What's Changed

### Features

- assess a repository other than the one the workflow runs in

### Bug Fixes

- **deps:** patch vulnerable docs site dependencies
- **wizard:** drop the unused webkitdirectory type suppression

### Chores & Maintenance

- **deps:** update deps and pnpm
- refresh gitignore templates
- **deps:** update dependency @types/react to v19.3.3
- **deps:** update renovatebot/github-action action to v46.3.14

## v0.34.2 — 2026-12-07

### What's Changed

### Chores & Maintenance

- **deps:** update dependency minimatch to v11.0.10 [security]
- **deps:** match the minimatch range in the docs site and VS Code extension
- refresh gitignore templates
- **deps:** update deps

## v0.34.1 — 2026-11-30

### What's Changed

### Chores & Maintenance

- refresh gitignore templates

## v0.34.0 — 2026-11-20

### What's Changed

### Features

- **tag_range:** allow a range with no start tag

### Chores & Maintenance

- **deps:** update renovatebot/github-action action to v46.3.13

## v0.33.1 — 2026-11-17

### What's Changed

### Bug Fixes

- **deps:** update dependency minimatch to v11 [security]

### Chores & Maintenance

- **deps:** update dependency serialize-javascript to v7.1.3 [security]
- refresh gitignore templates

## v0.33.0 — 2026-11-11

### What's Changed

### Features

- **summary:** list every file questions can be about as candidate files

## v0.32.1 — 2026-11-09

### What's Changed

### Bug Fixes

- **ci:** stop the image cleanup deleting images that tags point at

### Chores & Maintenance

- update version to 0.4.0 and enhance changelog for Workflow Wizard features
- refresh gitignore templates

## v0.32.0 — 2026-11-03

### What's Changed

### Features

- 11 - Enhance tag range functionality and submission handling
- 10 - update commit range documentation to include tag_range functionality
- 9 - add documentation for assessing work between two tags and update related references
- 8 - enhance documentation for tag range functionality across various files
- 7 - add tag_range validation and handling across various components
- 6 - implement tag range functionality in workflow wizard, including validation and UI updates
- 5 - implement tag range functionality and related validations in workflow wizard
- 4 - update descriptions and implement tag_range handling in various components
- 3 - implement tag_range functionality and update related descriptions
- 2 - add tests for tag_range functionality in resolveSHAs
- 1 - add tag_range input for assessing work between specified tags

### Chores & Maintenance

- **jetbrains:** run the plugin verifier only when plugin code changes
- refresh gitignore templates
- **deps:** update react monorepo to v19.3.1
- **deps:** update renovatebot/github-action action to v46.3.9
- release VS Code extension 0.6.0 and JetBrains plugin 0.3.0

## v0.31.0 — 2026-10-23

### What's Changed

### Features

- **jetbrains:** read question sets and give each its own workflow file
- **vscode:** read question sets and give each its own workflow file
- add question_set to keep each workflow's questions apart
- **jetbrains:** add workflow help and the Workflow Wizard
- **jetbrains:** update version to 0.2.0 and revise changelog for clarity
- **jetbrains:** show an instructor each question's answer
- **docs:** add screenshots for JetBrains plugin usage
- **jetbrains:** say when the organization has not approved the app
- **jetbrains:** wrap questions, choose among issues, and notice new questions
- **jetbrains:** warn when the code has moved, and step through questions
- **jetbrains:** show the selected question and highlight its lines
- **jetbrains:** list the questions in a tool window
- **jetbrains:** add report parsing functionality and tests
- **jetbrains:** scaffold the JetBrains plugin with checks and a release workflow
- **devcontainer:** add JetBrains Gradle plugin and update Java feature configuration
- **extension:** update version to 0.4.5

### Documentation

- **jetbrains:** update marketplace screenshot details and clarify upload process
- **jetbrains:** add the student guide, reference page and listing text
- **jetbrains:** record the tool window and ready the first upload
- record J0 of the JetBrains plugin as done, except the first upload

### Chores & Maintenance

- **jetbrains:** set the version to 0.2.0, with J3 in it
- skip the branch image and VS Code checks for changes that cannot affect them

## v0.30.1 — 2026-10-19

### What's Changed

### Features

- implement new questions notification system in VS Code extension
- implement multi-file question handling in VS Code extension
- add Next Question and Previous Question functionality to VS Code extension

### Bug Fixes

- improve documentation for return types and clarify comments in git utilities

### Documentation

- update stable release status to 0.4.2 and include version details
- refine VS Code extension plan by updating phase details and clarifying sign-in process
- enhance VS Code extension plan with detailed instructor features and workflow file integration

### Chores & Maintenance

- refresh gitignore templates
- **ci:** Update README.md to clarify Marketplace sign-in process and remove outdated token reference

## v0.30.0 — 2026-10-10

### What's Changed

### Bug Fixes

- **vscode:** keep the Wizard's file preview quick on a large folder

### Chores & Maintenance

- **release:** enhance versioning and release workflow documentation
- add gmc

## v0.29.1 — 2026-10-10

### What's Changed

### Features

- **vscode:** open the Workflow Wizard in an editor tab
- **vscode:** check the action's inputs in a workflow file

### Documentation

- update docs
- update vscode extension plan

### Chores & Maintenance

- type-check the JavaScript with TypeScript, compiling nothing
- **vscode:** prepare the stable release 0.4.0

## v0.29.0 — 2026-10-07

### What's Changed

### Features

- **files:** add stack_templates to apply the same stack in every repository

### Chores & Maintenance

- refresh gitignore templates

## v0.28.0 — 2026-10-07

### What's Changed

### Features

- add preview_only to check a run's files without calling the AI

## v0.27.0 — 2026-10-07

### What's Changed

### Features

- **wizard:** preview which files a run would assess in the Files step
- **files:** forgive common pattern forms and protect secrets from broad overrides

### Refactoring

- **files:** share the file selection rules with the Workflow Wizard

## v0.26.0 — 2026-10-04

### What's Changed

### Features

- **prompt:** ask for spare questions to cover dropped ones

## v0.25.1 — 2026-10-04

### What's Changed

### Features

- **vscode:** show the answer alone in the instructor view
- **vscode:** add an instructor view with answers
- **vscode:** add a first-run walkthrough

### Bug Fixes

- **report:** leave binary and deleted files out of the assessed list

### Documentation

- update release notes and walkthrough details in plan

### Chores & Maintenance

- **vscode:** set the version to 0.2.2
- **deps:** bump packages
- **vscode:** set the version to 0.2.1

## v0.25.0 — 2026-10-04

### What's Changed

### Features

- put the questions in the issue as hidden data, and replace only GrillMyCode's own issues
- **vscode:** say when the folder is in Restricted Mode
- **vscode:** rename the extension to GrillMyCode Companion
- **vscode:** add the VS Code extension, phase 1

### Bug Fixes

- **workflows:** update paths-ignore to exclude additional directories in build workflows

### Documentation

- **vscode:** record the install route check and correct the guides
- **vscode:** add a screenshot and a changelog for the listing
- add guides for the GrillMyCode Companion extension
- bring the VS Code extension plan up to date
- updates

### Chores & Maintenance

- **vscode:** make the release workflow ready for a Microsoft Entra sign-in
- **vscode:** set the version to 0.2.0
- **vscode:** run the in-editor tests on Windows and macOS
- **vscode:** add the extension release workflow

## v0.24.0 — 2026-10-03

### What's Changed

### Features

- **exclude:** apply detected patterns inside each project folder

### Bug Fixes

- **exclude:** match detected patterns as written, without matchBase

## v0.23.0 — 2026-10-01

### What's Changed

### Features

- **wizard:** reorganize the Workflow Wizard and add starter_questions_one_in

## v0.22.0 — 2026-09-30

### What's Changed

### Features

- **ai:** skip compressed model copies and watch OpenRouter's quantization list
- make ai_temperature opt-in and let models run at their own settings

### Bug Fixes

- **prompt:** exempt broader and capped starter questions from the own-lines rule

### Documentation

- Add SVG diagrams for question funnel, release pipeline, and resubmission process; update slides to include new quiz pipeline section
- implement price range slider for model selection in workflow wizard

### Refactoring

- enhance question generation rules to ensure student code snippets are included
- clarify distractor requirements and response validation in prompt instructions
- improve reasoning effort handling and cost warnings in AI Provider step

## v0.21.1 — 2026-09-30

### What's Changed

### Bug Fixes

- **starter-code:** handle starter files edited before the assessed range

### Documentation

- note starter-code questions in the file sorting diagram

### Refactoring

- **context:** drop unused event-based diff base

### Chores & Maintenance

- **deps:** update renovatebot/github-action action to v46.3.4

## v0.21.0 — 2026-09-30

### What's Changed

### Features

- add starter_code and previous_work inputs

### Documentation

- enhance cost reminder section in AI Provider step with collapsible details
- update workflow wizard prompts and model selection details for clarity
- display selected model details in AI Provider step of workflow wizard
- update documentation to clarify Classroom 50 assignment requirements for private answer key

## v0.20.1 — 2026-09-28

### What's Changed

### Chores & Maintenance

- refresh gitignore templates

## v0.20.0 — 2026-09-27

### What's Changed

### Features

- **prompt:** have research runs list lookup targets before questions
- add research examples and validation for allowed openings in question emphasis tests
- update question opening rules to enforce bans on specific "What" forms and refine short-answer guidance based on research findings
- enhance research emphasis rules to clarify conditions for question types and improve test coverage
- add prompt text helpers and refactor imports
- enhance research emphasis rules to include lookup targets and prevent question repeats (1-3)
- add question emphasis feature to control question types generated questions

### Refactoring

- remove OpenRouter model snapshot and related code, switch to live fetching
- remove fetch-openrouter-models script as it is no longer needed
- implement code changes to enhance functionality and improve performance
- improve clarity and consistency in distractor reasoning requirements for quiz options
- refine research emphasis rules to specify conditions for "What" questions and enhance test coverage

### Chores & Maintenance

- remove obsolete merge=ours driver for action.yml

## v0.19.0 — 2026-09-27

### What's Changed

### Features

- add ai_reasoning_effort input and live OpenRouter data in the Wizard

### Refactoring

- enhance handling of placeholder distractors in quiz generation and related tests
- simplify distractor examples and clarify length rules for options

## v0.18.0 — 2026-09-27

### What's Changed

### Documentation

- update OpenAI model references

### Refactoring

- improve question prompt clarity and structure in various documentation files

## v0.17.1 — 2026-09-27

### What's Changed

### Documentation

- add OpenAI GPT-5.6 Luna model to OpenRouter integration and documentation

### Refactoring

- label each question block with its number above the snippet

## v0.17.0 — 2026-09-27

### What's Changed

### Features

- improve retry logic and error handling for rate limits in OpenRouter integration
- enhance code snippet handling and reporting
- implement handling for questions in questions.json and update related documentation
- enhance question handling by adding detailed logging for dropped questions
- add questions.json support for quiz generation

### Documentation

- clarify line number handling in questions.json and instructor repository documentation

### Refactoring

- prompt.js includes line numbers in snippets and updates related documentation (p3)
- refine formatting for ai output (p1)

### Chores & Maintenance

- **deps:** update renovatebot/github-action action to v46.3.3

## v0.16.3 — 2026-09-26

### What's Changed

### Chores & Maintenance

- update dependencies and package manager version

## v0.16.2 — 2026-09-26

### What's Changed

### Chores & Maintenance

- add internal logging

## v0.16.1 — 2026-09-26

### What's Changed

### Bug Fixes

- parse quiz questions that have no code snippet

## v0.16.0 — 2026-09-26

### What's Changed

### Features

- enhance assessment file exclusion details and summary reporting

### Bug Fixes

- update run summary messages to reflect assessment questions generation

### Documentation

- update Workflow Wizard icon and styles for improved presentation
- add images and update documentation

## v0.15.1 — 2026-09-25

### What's Changed

### Bug Fixes

- redact instructor_repo_token in the debug input dump

### Documentation

- remove stale facts and duplicated content

### Refactoring

- move the issue body length limit into constants

## v0.15.0 — 2026-09-25

### What's Changed

### Features

- mark student lines in existing files and add codebase context

## v0.14.0 — 2026-09-25

### What's Changed

### Bug Fixes

- **release:** escape `<` and `{` in docs release notes

### Chores & Maintenance

- **release:** publish under the v0 major tag

## v0.13.0 — 2026-09-25

### What's Changed

### Features

- add `tag:<name>` option to tag_diff_base

## v0.12.0 — 2026-09-25

### What's Changed

### Refactoring

- keep repository labels once written
- add the GrillMyCode logo to the issue, PDF and instructor README

## v0.11.2 — 2026-09-24

### What's Changed

### Bug Fixes

- improve git pull handling in LMS quiz generation workflow

## v0.11.1 — 2026-09-24

### What's Changed

### Refactoring

- adjust PDF generation with embedded logo and update documentation

## v0.11.0 — 2026-09-23

### What's Changed

### Features

- add the GrillMyCode logo to the issue, PDF and instructor README

## v0.10.3 — 2026-09-23

### What's Changed

### Documentation

- reorganize docs site into gentle guides and technical reference

## v0.10.2 — 2026-09-23

### What's Changed

### Bug Fixes

- repair unopened code fences and withhold unstripped answers

## v0.10.1 — 2026-09-23

### What's Changed

### Refactoring

- exclude editor config and diagrams, drop questions about unassessed files

## v0.10.0 — 2026-09-23

### What's Changed

### Features

- stand the marker sweep down after 10 days without a delivery
- reconcile repository markers against live assessment state

### Documentation

- update StepFun model version from 3.5 to 3.7
- rebrand docs site

## v0.9.0 — 2026-09-22

### What's Changed

### Features

- mark assessed repositories in GitHub's own metadata

## v0.8.0 — 2026-09-22

### What's Changed

### Features

- gate distractor generation on instructor repository token

### Documentation

- enhance OpenRouter integration with model routing variants

## v0.7.0 — 2026-09-21

### What's Changed

### Features

- flag resubmissions under the same submission tag

## v0.6.0 — 2026-09-21

### What's Changed

### Features

- recognise only instructor-defined submission tags
- add submission tag trigger with per-tag delivery groups
- enhance raw AI output provenance metadata and response handling

### Documentation

- added internal docs

## v0.5.4 — 2026-09-18

### What's Changed

### Bug Fixes

- enhance separator normalization to prevent question merging in quiz generation
- implement answer-only trimming for include_answers in stripAnswers

### Refactoring

- streamline answer stripping logic and enhance question redaction process

## v0.5.3 — 2026-09-18

### What's Changed

### Features

- add raw AI output file for diagnostics alongside assessments

## v0.5.2 — 2026-09-17

### What's Changed

### Bug Fixes

- implement extractContextSummary to handle summary extraction and recovery from drifted markers
- enhance quiz generation to handle blank options and duplicate distractors

## v0.5.1 — 2026-09-17

### What's Changed

### Bug Fixes

- update quiz filenames to include question count for clarity and manage superseded packages
- enhance answer stripping to prevent unintended question deletions during distractor processing
- retain answer-container markers for instructor copy to ensure correct distractor parsing
- clarify mandatory prompt formatting rules for quiz question outputs

### Documentation

- updated internal docs
- update documentation links

### Chores & Maintenance

- update lint-staged to version 17.5.1 in package.json and pnpm-lock.yaml

## v0.5.0 — 2026-09-13

### What's Changed

### Features

- add Brightspace CSV export option alongside IMSCC quiz package

## v0.4.0 — 2026-09-13

### What's Changed

### Features

- improve issue handling by ensuring exact title matches and adding duplicate deletion warnings
- update AI retry logic to cap Retry-After at 30 seconds and enhance documentation
- enhance AI error handling and add comprehensive tests for response validation
- implement question counting and bolding functionality with tests
- implement AI output post-processing functions and tests

### Bug Fixes

- honour head_sha without requiring base_sha
- use null-byte sentinels in answer stripping
- improve job summary error handling

### Refactoring

- minor changes

## v0.3.1 — 2026-09-13

### What's Changed

### Refactoring

- enhance file exclusion patterns and add tests for depth-independent matching

## v0.3.0 — 2026-09-11

### What's Changed

### Refactoring

- enhance instructor repository delivery for Classroom 50 assignments

## v0.2.8 — 2026-09-11

### What's Changed

### Features

- add summary file table limit and diff stat function for assessed files

### Bug Fixes

- improve student login resolution for assessments in various workflows

### Documentation

- update manual dispatch documentation and improve assignment context handling in YAML generation

## v0.2.7 — 2026-09-08

### What's Changed

### Bug Fixes

- clean up release notes

## v0.2.6 — 2026-09-08

### What's Changed

### Bug Fixes

- update OpenRouter API key instructions for organization-level secret usage
- remove duplicate manual run overrides entry in workflow wizard

## v0.2.5 — 2026-09-08

### What's Changed

### Bug Fixes

- add question renumbering function and update prompt documentation

## v0.2.4 — 2026-09-08

### What's Changed

### Features

- enhance documentation for manual run overrides and empty assessment handling
- add fail_on_empty_assessment input to control run failure behavior
- add workflow_dispatch input overrides for manual runs

## v0.2.3 — 2026-09-08

### What's Changed

### Documentation

- updated images in site

## v0.2.2 — 2026-09-07

### What's Changed

### Documentation

- enhance guidance for Classroom 50 empty-repository assignments

## v0.2.1 — 2026-09-07

### What's Changed

### Documentation

- update documentation for Classroom 50 empty-repository assignments

## v0.2.0 — 2026-09-07

### What's Changed

### Refactoring

- set GrillMyCode to use OpenRouter as the sole AI provider

## v0.1.3 — 2026-09-07

### What's Changed

### Chores & Maintenance

- update dependencies
- refresh gitignore templates

## v0.1.2 — 2026-09-07

### What's Changed

### Documentation

- enhance instructor repository delivery documentation and troubleshooting guidance
- update Workflow Wizard paths and instructor repository delivery instructions

### Chores & Maintenance

- improve release note generation by using full commit messages and handling multiple entries

## v0.1.1 — 2026-09-06

### What's Changed

### Bug Fixes

- **instructor repo:** keep the generated quiz workflow and README in sync on every delivery, so an instructor repository created by an earlier release picks up quiz-generation fixes on its own instead of needing them pasted in by hand
- **instructor repo:** handle GitHub rate limits when a whole class pushes at once, and fail fast on a PAT missing the `workflow` scope rather than sitting through the full backoff before reporting it

### Documentation

- update README and documentation for instructor repository delivery and workflow synchronization

### Chores & Maintenance

- automate cleanup of untagged GHCR image versions
- upgrade pnpm to v12.3.4

## v0.1.0 — 2026-09-05

### What's Changed

### Features

- generate LMS quiz packages for any Common Cartridge LMS

### Documentation

- record LMS quiz generation known issues
- document LMS quiz workflow behaviour for instructors

### Chores & Maintenance

- update packageManager version to pnpm@11.25.0 in package.json

## v0.0.24 — 2026-09-01

### What's Changed

### Bug Fixes

- add .classroom50.yaml to always exclude list
- update dependency audit command to ignore unfixable issues
- update Tencent Hy3 model reference in documentation and code

### Documentation

- update Google Gemini model version to 3.5 in code and documentation

### Chores & Maintenance

- update deps

## v0.0.23 — 2026-08-31

### What's Changed

### Bug Fixes

- improve pre-push hook to allow tag pushes on main branch
- point footer Classroom 50 link to renamed guide slug

### Chores & Maintenance

- refresh gitignore templates
- updated dependencies via pnpm
- updated dependencies via pnpm

## v0.0.22 — 2026-07-23

### What's Changed

### Features

- implement code stripping for leak checks and enhance question redaction logic

### Bug Fixes

- include pnpm-workspace.yaml in Dockerfile for dependency installation
- update vite version to avoid vulnerabilities in vitest dependencies
- update link for Classroom 50 guides to point to GitHub Classroom

### Refactoring

- update documentation and code references from GitHub Classroom to Classroom 50

### Chores & Maintenance

- update package overrides in pnpm-workspace.yaml for compatibility and security
- update package manager version to pnpm@11.7.0
- update .gitignore
- remove settings.local.json from tracking

## v0.0.21 — 2026-06-12

### What's Changed

### Documentation

- update description for Flexible Delivery feature in HomepageFeatures
- format instructor context for better readability in workflow documentation
- enhance instructor context for assignments in workflow documentation
- add warning to concurrency setting in workflow documentation

### Refactoring

- update package manager version to pnpm@11.6.0
- clarify question generation instructions in prompt builder
- update terminology from "Incorrect Options for Quiz" to "Distractors for Multiple-Choice Quiz"
- update paths-ignore to include LICENSE in branch and staging build workflows
- update package manager version to pnpm@11.5.3
- handle AI provider error responses with retry logic
- update package manager version to pnpm@11.5.2
- enhance guidelines for short-answer question justification and symmetry
- enhance length and elaboration guidelines for answer options in question formatting
- enhance guidelines for correct answer and distractor length in question options
- add justification symmetry rule for answer options in question constraints
- clarify length requirements in question formatting

### Chores & Maintenance

- add BSD 3-Clause License and update license in package.json

## v0.0.20 — 2026-06-04

### What's Changed

### Features

- add concurrency settings to workflows and update FAQ for clarity

### Documentation

- clarify issue body update process in FAQ
- add troubleshooting section for OpenRouter configuration errors in FAQ

## v0.0.19 — 2026-06-03

### What's Changed

### Features

- enhance stack detection to support Grails by adding detection for grails-app directory
- enhance stack detection to support Elixir by adding mix.exs dependency scans
- enhance stack detection to support Ruby by adding Gemfile dependency scans
- enhance stack detection to support additional signals and improve PHP framework identification

### Bug Fixes

- update exclude patterns to include Python tool caches not covered by the bundled template

## v0.0.18 — 2026-06-03

### What's Changed

### Bug Fixes

- update link to example workflows in getting started documentation
- update issue mutation for issue updates

### Refactoring

- update pre-push hook to improve main branch protection and add docs-site build verification; update example workflows link in docs
- update workflow triggers to use workflow_dispatch and improve formatting in documentation
- rework workflow triggers to use push events instead of pull requests; update documentation and code comments accordingly

### Chores & Maintenance

- remove obsolete push-to-branch workflow documentation

## v0.0.17 — 2026-06-03

### What's Changed

### Features

- update GitHub API version to 2026-03-10
- bold question lines in assessment output

### Bug Fixes

- improve regex for identifying question block headers in normaliseSeparators
- protect fenced code blocks in answer stripping to prevent corruption of question output
- add normaliseSeparators to ensure thematic breaks between question blocks

### Documentation

- internal

### Refactoring

- remove references to .assessment folder

## v0.0.16 — 2026-06-02

### What's Changed

### Features

- update workflows to ignore changes in docs directory

## v0.0.15 — 2026-06-02

### What's Changed

### Features

- enhance student login resolution and skip committers handling
- implement untrusted input boundary for student submissions

### Bug Fixes

- rename context parameter clarity

### Documentation

- enhance security notes for assignment context and inputs

## v0.0.14 — 2026-06-02

### What's Changed

### Bug Fixes

- clarify wording in StepFileOptions component regarding code comments
- clarify wording in the StepFileOptions component description

### Refactoring

- add FAQ entry about missing questions in student reports and clarify answer container requirements
- add sanitising renderer for PDF generation

### Chores & Maintenance

- update packageManager version to pnpm@11.5.1
- update packageManager version to pnpm@11.5.1

### Other

- enhance question formatting by splitting bold markers around inline code
- make question text bold for easier reading

## v0.0.13 — 2026-06-02

### What's Changed

### Refactoring

- rename `additional context` label to `instructor context` for clarity
- rename `additional_context` to `instructor_context` across the codebase

## v0.0.12 — 2026-06-02

### What's Changed

### Features

- enhance stripAnswers function to improve answer stripping logic for quiz generation
- add studentLogin parameter to run function for enhanced context handling
- add safeFilePart function for filesystem-safe string handling and update PDF filename generation

### Documentation

- add timeout-minutes to generate-questions job in workflow examples
- fixed broken links in AI Providers category

### Refactoring

- update PDF filename generation to include a prefix for better identification

## v0.0.11 — 2026-06-02

### What's Changed

### Features

- add functionality to pin newly created gmc issues

### Bug Fixes

- update pnpm-workspace.yaml to use allowBuilds for puppeteer and clarify comments
- rename pnpm.yaml to pnpm-workspace.yaml and update paths in workflows
- add pnpm.yaml to workflow ignore lists for branch and staging builds
- adjust PDF margin settings for improved layout and add logging for issue body length
- update GitHub issue body limit to 65,000 characters
- enhance PDF asset upload to handle concurrent uploads and retry on conflict
- improve PDF generation logging and handle issue body length limit
- add PDF options for margin, background printing, and header/footer templates
- enhance PDF download link with a badge for better visibility
- add source repository information to PDF report generation
- add token parameter for secure PDF asset upload and improve upload method
- enhance PDF generation and upload logging for better debugging
- improve PDF asset upload reliability by using direct upload URL
- enhance PDF generation options for better compatibility in Docker
- handle empty PDF content and improve upload asset parameters

### Documentation

- update to clarify assessment issue pinning and PDF generation details
- add documentation for GrillMyCode GitHub App and its permissions
- comprehensive updates to documentation
- enhance OpenRouter setup instructions and add links for clarity

### Refactoring

- streamline output file handling and remove commit delivery
- **workflow:** remove issue types from workflow dispatch configuration
- **workflow:** update Renovate workflow permissions and issue types
- **workflow:** add formatting step for gitignore templates output file
- **workflow:** update app token usage in refresh gitignore templates workflow
- **ci:** update renovate
- **ci:** update paths ignored in GitHub workflows for better clarity and maintenance
- standardize project name to 'GrillMyCode' across all files
- remove GitHub Discussions delivery option and related configurations

### Chores & Maintenance

- **deps:** update dependency lint-staged to v17.0.7
- **deps:** update actions/setup-node action to v6
- **deps:** update commitlint monorepo to v21.0.2
- **deps:** update dependency lint-staged to v17.0.6

## v0.0.10 — 2026-06-01

### What's Changed

### Documentation

- enhance OpenRouter setup instructions and add links for clarity

### Refactoring

- standardize project name to 'GrillMyCode' across all files

## v0.0.9 — 2026-05-31

### What's Changed

### Refactoring

- remove GitHub Discussions delivery option and related configurations

## v0.0.8 — 2026-05-31

### What's Changed

### Documentation

- **wizard:** reorder workflow steps and update step index references for clarity
- update AI provider and model descriptions, enhance workflow wizard labels, and clarify context file examples
- add vetted models for OpenRouter to enhance user guidance

### Refactoring

- update default discussion category from 'Assessments' to 'GrillMyCode'

## v0.0.7 — 2026-05-31

### What's Changed

### Features

- implement retry logic for writing assessment files to instructor repository for concurrency purposes

## v0.0.6 — 2026-05-31

### What's Changed

### Features

- update README template to include workflow URL for generating Brightspace quizzes

### Refactoring

- replace student questions workflow with generate Brightspace quizzes workflow and update README

## v0.0.5 — 2026-05-31

### What's Changed

### Features

- add README template for generated instructor repo with detailed structure and usage instructions

### Documentation

- update instructor repository setup and delivery process with README and quiz export details

## v0.0.4 — 2026-05-31

### What's Changed

### Features

- enhance question generation with context summary and improved prompt instructions

### Documentation

- clarify output descriptions for generated questions in using-outputs and inputs-outputs guides
- **wizard:** add Google Gemini 3.1 Flash Lite model to list of options
- **rationale:** update wording for clarity on code submission sources

## v0.0.3 — 2026-05-31

### What's Changed

### Bug Fixes

- **prompt:** enforce mandatory question structure with filename headers and code snippets
- **ci:** add update floating version tags step to release workflow

### Documentation

- **exclude-patterns:** update description of Docker image template management
- **wizard:** add Xiaomi Mimo V2.5 Pro to OpenRouter model options

### Refactoring

- **stack-detection:** streamline template loading and error handling

## v0.0 — 2026-05-31

### What's Changed

### Features

- **ci:** add categorized release notes generation to release workflow
- enhance issue and PR comment updates with regeneration notes
- add FAQ section to documentation and update navigation

### Bug Fixes

- **docs:** update FAQ link to be version-aware in Docusaurus config

### Documentation

- remove unused sidebar entry from Docusaurus config
- update release notes for version 1.0.1

## v1 — 2026-05-31

### What's Changed

### Features

- **ci:** add categorized release notes generation to release workflow
- enhance issue and PR comment updates with regeneration notes
- add FAQ section to documentation and update navigation

### Bug Fixes

- **docs:** update FAQ link to be version-aware in Docusaurus config

### Documentation

- remove unused sidebar entry from Docusaurus config
- update release notes for version 1.0.1

## v0.0.2 — 2026-05-31

### What's Changed

### Features

- **ci:** add categorized release notes generation to release workflow
- enhance issue and PR comment updates with regeneration notes
- add FAQ section to documentation and update navigation

### Bug Fixes

- **docs:** update FAQ link to be version-aware in Docusaurus config

### Documentation

- remove unused sidebar entry from Docusaurus config
- update release notes for version 1.0.1

## v0.0.1 — 2026-05-31

### What's Changed
* chore: remove dependabot configuration and add renovate workflow with… by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/51
* chore(deps-dev): bump eslint from 10.4.0 to 10.4.1 by @dependabot[bot] in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/50
* fix(docs): version routing under /docs/vN, auto-derived from versions… by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/52
* feat: introduce versioning of Workflow Wizard for generating GitHub A… by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/53


**Full Changelog**: https://github.com/NSCC-ITC-Assessment/GrillMyCode/compare/v0.0.0...v0.0.1

## v0.0.0 — 2026-05-30

### What's Changed
* feat: add Docusaurus site for actions documentation by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/20
* fix: remove version specification for pnpm action setup by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/22
* docs: add comprehensive documentation for GrillMyCode GitHub Action by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/24
* feat: add ai_retry_max_attempts input for configurable retry logic in… by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/26
* chore(deps): bump actions/upload-pages-artifact from 3 to 5 by @dependabot[bot] in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/27
* chore(deps): bump actions/deploy-pages from 4 to 5 by @dependabot[bot] in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/28
* chore(deps-dev): bump @commitlint/cli from 20.5.3 to 21.0.1 by @dependabot[bot] in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/29
* chore(deps-dev): bump vitest from 4.1.5 to 4.1.6 by @dependabot[bot] in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/30
* chore(deps-dev): bump @commitlint/config-conventional from 20.5.3 to 21.0.1 by @dependabot[bot] in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/31
* chore(deps-dev): bump lint-staged from 16.4.0 to 17.0.4 by @dependabot[bot] in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/32
* 18 assignment context by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/33
* fix: add DEFAULT_ASSIGNMENT_CONTEXT_MAX_CHARS const to limit characte… by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/35
* Instructor resources by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/38
* chore(deps-dev): bump lint-staged from 17.0.4 to 17.0.5 by @dependabot[bot] in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/39
* chore(deps-dev): bump vitest from 4.1.6 to 4.1.7 by @dependabot[bot] in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/40
* chore(deps-dev): bump eslint from 10.3.0 to 10.4.0 by @dependabot[bot] in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/41
* Generate quiz by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/42
* Gen question choices by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/43
* Workflow wizard by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/44
* Release update by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/45
* feat!: auto-detect repo stack for exclude patterns; rename exclude_pa… by @w0244079 in https://github.com/NSCC-ITC-Assessment/GrillMyCode/pull/46


**Full Changelog**: https://github.com/NSCC-ITC-Assessment/GrillMyCode/commits/v0.0.0
