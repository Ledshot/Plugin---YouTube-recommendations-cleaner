# Contributing to YouTube Recommendations Cleaner

Thank you for your interest in contributing to YouTube Recommendations Cleaner!

Contributions of all kinds are welcome, including bug fixes, new features, improvements to existing functionality, documentation and testing.

This document explains how to get involved, set up a local development environment, follow the project's development conventions and submit changes.

## Table of Contents

- [Ways to Contribute](#ways-to-contribute)
- [Before You Start](#before-you-start)
- [Development Environment](#development-environment)
- [Branching Strategy](#branching-strategy)
- [Coding Standards](#coding-standards)
- [Testing](#testing)
- [Pull Request Process](#pull-request-process)
- [Commit Messages](#commit-messages)
- [Versioning and Releases](#versioning-and-releases)
- [Code of Conduct](#code-of-conduct)

---

## Ways to Contribute

There are several ways to help improve YouTube Recommendations Cleaner.

### Bug Reports

If you encounter unexpected behaviour:

1. Check the existing GitHub issues to see whether the problem has already been reported.
2. If an existing issue covers the problem, add any additional information that might help.
3. If the issue is new, open a bug report with clear steps to reproduce it.
4. Include relevant browser information, screenshots and developer console output where appropriate.

### Feature Requests

Suggestions for new functionality are welcome.

Before implementing a new feature:

1. Check whether the functionality has already been requested.
2. Open a feature request describing the proposed behaviour.
3. Explain the problem the feature would solve.
4. Allow time for discussion before beginning significant development.

### Code Contributions

Contributions may include:

- Fixing existing bugs.
- Introducing new functionality.
- Improving existing filtering logic.
- Improving performance and reliability.
- Refactoring code to improve maintainability.
- Adding or improving automated tests.

### Documentation

Improvements to documentation are also valuable. This includes correcting mistakes, improving instructions and documenting existing functionality.

---

## Before You Start

All development work should ideally be associated with a GitHub issue.

Before creating a branch:

1. Check the existing issues for related work.
2. If no issue exists, create one describing the proposed change.
3. For larger changes, discuss the approach before starting implementation.
4. Avoid duplicating work already assigned to another contributor.

Contributions should remain focused on their associated issue. Unrelated changes should be submitted separately.

---

## Development Environment

You will need the following software:

- Git
- Node.js and npm
- Google Chrome or another Chromium-based browser
- A code editor of your choice

### Getting Started

Clone the repository:

```bash
git clone https://github.com/Ledshot/Plugin---YouTube-recommendations-cleaner.git
```

Navigate into the project directory:

```bash
cd Plugin---YouTube-recommendations-cleaner
```

Install the project dependencies:

```bash
npm ci
```

### Loading the Extension

To test the extension locally:

1. Open Google Chrome.
2. Navigate to `chrome://extensions/`.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Select the project's extension directory.
6. Open YouTube and verify the functionality.

After making changes to extension files, reload the extension from the Chrome extensions page where necessary.

---

## Branching Strategy

All contributions should be developed on a separate branch rather than directly on `main`.

Branches should follow the project's naming convention:

```text
<type>/<issue-number>-<short-description>
```

### Branch Types

| Prefix | Purpose |
|---|---|
| `feature/` | New functionality or enhancements |
| `bug/` | Bug fixes |
| `task/` | Maintenance, refactoring and general development tasks |

### Branch Naming Examples

```text
feature/0024-channel-whitelist
bug/0026-blocked-videos-on-end-cards
task/0062-settings-menu-cleanup
```

Branch naming requirements:

- Use the associated GitHub issue number.
- Pad issue numbers to four digits where necessary.
- Use lowercase letters.
- Separate words using hyphens.
- Keep descriptions short and meaningful.

Branches should be created from the latest `main` branch.

Pull requests should target `main`.

---

## Coding Standards

All contributions should follow the existing coding patterns and architecture of the project.

The overall objective is to maintain readable, reliable and maintainable code.

### General Guidelines

- Write clear and descriptive code.
- Keep functions focused on a single responsibility.
- Avoid unnecessary code duplication.
- Reuse existing functionality where appropriate.
- Avoid introducing unnecessary dependencies.
- Remove unused variables, functions and debugging statements.
- Handle unexpected or missing data safely.
- Avoid unrelated refactoring within feature or bug-fix contributions.

### JavaScript

When working with JavaScript:

- Use descriptive variable and function names.
- Follow existing naming conventions.
- Prefer modern JavaScript syntax where appropriate.
- Avoid unnecessary global variables.
- Keep asynchronous operations predictable.
- Ensure DOM selectors and event handlers account for YouTube's dynamically updated interface.

### YouTube Compatibility

YouTube frequently changes its page structure and dynamically renders content.

When modifying DOM interaction or filtering logic:

- Avoid relying on brittle selectors where more reliable alternatives exist.
- Account for dynamically loaded content.
- Avoid unnecessarily processing the same elements repeatedly.
- Ensure filtering works across the relevant YouTube pages and layouts.
- Avoid interfering with YouTube's existing functionality.

### Debugging

Use the project's existing debugging functionality where possible.

Remove temporary debugging statements before submitting a pull request. Do not introduce additional debugging commands or settings without a clear requirement.

---

## Testing

Automated testing is an important part of maintaining the project's reliability.

The project uses **Vitest** for automated testing, with tests covering the extension's functionality.

### Testing Requirements

Contributors should:

1. Run the existing automated test suite before submitting changes.
2. Add or update tests when introducing or modifying functionality.
3. Ensure existing tests continue to pass.
4. Test relevant functionality manually in Chrome where appropriate.
5. Verify that changes do not introduce regressions elsewhere in the extension.

### Running Tests

Install dependencies if you haven't already:

```bash
npm ci
```

Run the automated test suite:

```bash
npm test
```

The test suite should complete successfully before a pull request is submitted.

### Test Coverage

New functionality should include appropriate automated tests.

Bug fixes should include regression tests where practical, ensuring that the original problem does not return in a future update.

Tests should cover relevant edge cases, unexpected input and interactions with existing functionality.

---

## Pull Request Process

All code contributions must be submitted through a GitHub Pull Request.

### Creating a Pull Request

Once development and testing are complete:

1. Push your branch to GitHub.
2. Open a pull request against `main`.
3. Provide a clear and descriptive title.
4. Link the associated GitHub issue.
5. Describe the changes being introduced.
6. Explain how the changes have been tested.
7. Include screenshots or recordings where visual changes are involved.

Where appropriate, use GitHub's closing keywords:

```text
Closes #123
```

This automatically links the pull request to the associated issue and closes it when the pull request is merged.

### Pull Request Labels

Pull requests must include the appropriate development and versioning labels.

The issue's existing labels should be carried across to its associated pull request.

Exactly one version label must be selected:

- `version:major`
- `version:minor`
- `version:patch`

The version label determines the type of release increment associated with the contribution.

### Pull Request Requirements

Before a pull request can be considered ready for merging:

- The contribution must be relevant to the associated issue.
- Automated tests must pass.
- New or modified functionality must have appropriate test coverage.
- Any identified regressions must be resolved.
- The pull request must contain an appropriate version label.
- Any requested review changes must be addressed.

Keep pull requests focused and avoid combining unrelated changes.

---

## Commit Messages

Commit messages should clearly describe the changes introduced.

Use concise, descriptive messages that explain what has changed rather than simply stating that something was updated.

### Examples

```text
Fix blocked videos appearing on end cards
Add tests for Shorts filtering
Improve recommendation filtering performance
Update settings menu navigation
```

Avoid vague messages such as:

```text
Updates
Changes
Fixes
Miscellaneous
```

Where possible, keep commits focused on a single logical change.

---

## Versioning and Releases

The project uses an automated versioning approach.

Version numbers follow this format:

```text
Release.Major.YY.MM.DD.Patch
```

For example:

```text
0.4.26.12.23.0
```

The version components represent:

| Component | Description |
|---|---|
| Release | Current release generation |
| Major | Major feature or compatibility milestone |
| YY | Two-digit year |
| MM | Release month |
| DD | Release day |
| Patch | Additional patch releases on the same date |

### Version Labels

The version label assigned to a pull request determines the release increment:

- **Major:** Significant changes, breaking changes or major milestones.
- **Minor:** New functionality or enhancements.
- **Patch:** Bug fixes and minor improvements.

Version numbers are managed through the project's automated versioning workflow.

Contributors should select the appropriate version label rather than manually changing version numbers unless specifically requested.

---

## Code of Conduct

All contributors are expected to interact respectfully and constructively.

We welcome contributions from people with different backgrounds and levels of experience.

Please:

- Be respectful and considerate.
- Provide constructive feedback.
- Accept feedback professionally.
- Focus discussions on the work rather than individuals.
- Help maintain a welcoming and collaborative environment.

Unacceptable behaviour will not be tolerated.

---

## Getting Help

If you have questions about contributing, encounter difficulties setting up the project or need clarification about an issue, please use the repository's GitHub Issues or Discussions where appropriate.

For project-related questions, open an issue and provide enough context for others to understand the problem.

Thank you for helping make YouTube Recommendations Cleaner better!
