# Changelog

Notable changes to this repository, newest first. Each PR adds a Changie
fragment under `.changes/unreleased/`; merging to `main` releases them.

## v0.4.0 - 2026-12-30

### Changed

* A change of the Dockerfile goes to the model review

### Fixed

* Kit: the copy in kit/ is the kit of tnwks-coe again, so render accepts its views, and Renovate leaves kit/ alone

## v0.3.5 - 2026-12-30

### Fixed

* Dependency updates: feat(container): update node runtime to v24.24.0 (#15)

## v0.3.4 - 2026-12-28

### Fixed

* Dependency updates: fix(node): update @modelcontextprotocol/node to 2.1.3 (#7)

## v0.3.3 - 2026-12-28

### Fixed

* Dependency updates: feat(node): update lucide-static to 1.96.0 (#14)

## v0.3.2 - 2026-12-28

### Fixed

* Dependency updates: feat(node): update @modelcontextprotocol/server to 2.6.0 (#12)

## v0.3.1 - 2026-12-25

### Fixed

* Dependency updates: fix(node): update prettier to 3.10.3 (#8)

## v0.3.0 - 2026-12-21

### Added

* A tier file for the merge check and a CODEOWNERS file with the same owner-only paths, so that the reviewer App can review the agent pull requests here and a review ruleset can require the review of the owner on those paths (design 0011 of tnwks-coe).

## v0.2.0 - 2026-12-20

### Changed

* Template app-repo-template v0.20.3 (shared workflows v1.17.4): PRIVACY_TERMS comes from the environment privacy, and a PR is checked by privacy-pr.yaml (status privacy / pr).

## v0.1.1 - 2026-12-19

### Fixed

* Release: the caller passes RELEASE_APP_PRIVATE_KEY by name again, so the release job in the environment release gets its key.

### Security

* The release job takes RELEASE_APP_PRIVATE_KEY from the environment release, which deploys from main only, instead of a repository secret (github-workflows v1.17.0).

## v0.1.0 - 2026-12-05

### Added

* The diagram server: render and kit over MCP Streamable HTTP, with the exporter of the coe-diagram kit of tnwks-coe in headless Chromium.
