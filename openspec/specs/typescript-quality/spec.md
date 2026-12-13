# typescript-quality Specification

## Purpose

Defines the code-quality baseline for datencafe and its companion libraries:
strict TypeScript across all sources and a runnable, meaningful automated test
suite, so the codebase stays teachable and safe to refactor.

## Requirements

### Requirement: Strict TypeScript everywhere
All source files in datencafe and its companion libraries SHALL be TypeScript
compiled in strict mode, with no untyped `any` escaping into public interfaces
and no JavaScript source files remaining.

#### Scenario: Strict compilation
- **WHEN** the project is type-checked in strict mode
- **THEN** it compiles with no type errors

#### Scenario: No JS sources
- **WHEN** the source trees are scanned
- **THEN** application source files are `.ts`/`.vue` (with `<script lang="ts">`) and no plain-JS modules remain

### Requirement: Automated unit tests
The project SHALL include unit tests for the data engine and the core node
operations, runnable by a single documented command.

#### Scenario: Run unit tests
- **WHEN** the developer runs the test command
- **THEN** the data-engine and node-operation tests execute and report pass/fail

#### Scenario: Regression guard
- **WHEN** a data operation's behaviour changes unintentionally
- **THEN** a failing unit test detects it

### Requirement: Component and integration tests
The project SHALL include component tests for the pipeline editor/shell and an
integration test for design export followed by import.

#### Scenario: Component test
- **WHEN** the component test suite runs
- **THEN** key components (editor, shell) mount and respond to user events

#### Scenario: Import/export integration test
- **WHEN** the integration test exports a design and imports it back
- **THEN** it asserts the restored design matches the original

### Requirement: Shared tooling and CI
The companion libraries and the app SHALL share one toolchain (TypeScript
config, test runner) and the test suite SHALL be runnable in continuous
integration.

#### Scenario: Consistent toolchain
- **WHEN** the repository is set up for development
- **THEN** a single toolchain builds and tests app and libraries

#### Scenario: CI run
- **WHEN** continuous integration runs
- **THEN** it type-checks and runs the test suite, failing the build on error
