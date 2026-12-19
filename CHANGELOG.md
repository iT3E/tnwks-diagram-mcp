# Changelog

Notable changes to this repository, newest first. Each PR adds a Changie
fragment under `.changes/unreleased/`; merging to `main` releases them.

## v0.1.1 - 2026-12-19

### Fixed

* Release: the caller passes RELEASE_APP_PRIVATE_KEY by name again, so the release job in the environment release gets its key.

### Security

* The release job takes RELEASE_APP_PRIVATE_KEY from the environment release, which deploys from main only, instead of a repository secret (github-workflows v1.17.0).

## v0.1.0 - 2026-12-05

### Added

* The diagram server: render and kit over MCP Streamable HTTP, with the exporter of the coe-diagram kit of tnwks-coe in headless Chromium.
