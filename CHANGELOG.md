# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.20] - 2026-11-29

### Changed
- Republished build with no functional changes.

## [1.0.19] - 2026-11-29

### Changed
- Maintenance release; build artifacts regenerated with no functional changes.

## [1.0.18] - 2026-11-29

### Changed
- Rebuilt release artifacts with no functional changes.

## [1.0.17] - 2026-11-29

### Changed
- Republished build with no functional changes.

## [1.0.16] - 2026-11-29

### Changed
- Republished build with no functional changes.

## [1.0.15] - 2026-11-29

### Changed
- Republished build with no functional changes.

## [1.0.14] - 2026-11-29

### Changed
- Maintenance release; build artifacts regenerated with no functional changes.

## [1.0.13] - 2026-11-29

### Changed
- Rebuilt release artifacts with no functional changes.

## [1.0.12] - 2026-11-29

### Changed
- Republished build with no functional changes.

## [1.0.11] - 2026-11-29

### Changed
- Maintenance release; build artifacts regenerated with no functional changes.

## [1.0.10] - 2026-11-29

### Changed
- Rebuilt release artifacts with no functional changes.

## [1.0.9] - 2026-11-29

### Changed
- Republished build with no functional changes.

## [1.0.8] - 2026-11-29

### Changed
- Republished build with no functional changes.

## [1.0.7] - 2026-11-29

### Changed
- Maintenance release; build artifacts regenerated with no functional changes.

## [1.0.6] - 2026-11-29

### Changed
- Rebuilt release artifacts with no functional changes.

## [1.0.5] - 2026-11-29

### Changed
- Republished build with no functional changes.

## [1.0.4] - 2026-11-29

### Changed
- Republished build with no functional changes.

## [1.0.3] - 2026-11-28

### Changed
- Rewrote `README.md` with clearer user-focused onboarding, usage walkthroughs, supported syntax overview, settings reference, and privacy details.
- Added demo screenshots under `screenshots/` showcasing task status filters, double-click parent heading breadcrumbs, full outline tree mode, creation time tooltips, and collapsible headings.

## [1.0.2] - 2026-11-28

### Changed
- Implemented declarative `getSettingDefinitions()`, `getControlValue()`, and `setControlValue()` on `TodosSettingTab` for Obsidian 1.13.0+ settings search support while keeping `display()` fallback for Obsidian 1.8.7–1.12.x.
- Replaced deprecated `this.display()` self-call with an internal `renderSettings()` helper to clear ESLint deprecation warnings.

## [1.0.1] - 2026-11-28

### Added
- Added GitHub build provenance artifact attestations (`actions/attest`) for `main.js` and `styles.css` in the release workflow.
- Added `CHANGELOG.md` and automated release notes extraction for tagged releases.

## [1.0.0] - 2026-11-28

### Added
- Dedicated `Todos` sidebar tab alongside Outline with an incomplete task count badge.
- Header filter pills for Incomplete, Completed, and All tasks, plus active-tab re-click toggle between Incomplete and All.
- Native Obsidian `MarkdownRenderer` support for math (`$...$` / `$$...$$`), formatting, and theme styling.
- Scroll-only navigation on click without moving the editor cursor, while preserving sidebar scroll position on re-render.
- Task creation time tooltip on hover (`➕ YYYY-MM-DD`, `created:: YYYY-MM-DD`, or locally cached first-seen timestamp).
- Double-click parent outline breadcrumb reveal for individual tasks when full outline mode is off.
- Optional full Outline tree mode in settings (`Show outline in Todos`, off by default) with indentation guides and hover-to-reveal collapse controls (`Left`, `Right`, `Bottom`).
- Automatic UI localization following Obsidian's configured app language (English / Chinese).
