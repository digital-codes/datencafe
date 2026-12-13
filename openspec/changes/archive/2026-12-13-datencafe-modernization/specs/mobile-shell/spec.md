# Spec Delta

## Purpose

Defines how the datencafe web app is packaged as a mobile application, so
learners can use it on phones and tablets with the current Capacitor tooling.

## ADDED Requirements

### Requirement: Current Capacitor packaging
The application SHALL be packaged for Android and iOS using the current
Capacitor major version, replacing Capacitor 4, and the web assets SHALL build
from the same Vite pipeline used for the web.

#### Scenario: Build mobile assets
- **WHEN** the mobile targets are built
- **THEN** the current Capacitor tooling syncs the Vite-built web assets into the native projects

#### Scenario: Legacy Capacitor removed
- **WHEN** the dependency manifest is reviewed
- **THEN** Capacitor 4 packages are gone and the current major is used

### Requirement: Core device capabilities
The packaged app SHALL retain its current device integrations (app lifecycle,
haptics/keyboard/status-bar and file access for dataset import) on the upgraded Capacitor.

#### Scenario: File import on device
- **WHEN** the user picks a dataset file inside the mobile app
- **THEN** the file is read and processed the same way as in the browser

#### Scenario: Lifecycle handling
- **WHEN** the app is backgrounded and resumed
- **THEN** the current design and workspace state are preserved
