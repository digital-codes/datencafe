# mobile-shell Specification

## Purpose

Defines how the datencafe web app reaches phones and tablets — as an
installable PWA from the same Vite pipeline, replacing the retired native
Capacitor packaging (owner decision 2026-12-13: native android/ios targets
dropped; Capacitor never imported at run time).

## Requirements

### Requirement: Installable PWA
The application SHALL be an installable PWA: a valid web app manifest with
icons, an offline-capable service worker for the app shell, and install
metadata (theme color) — all served from the same Vite build as the plain
web app.

#### Scenario: Manifest present
- **WHEN** the production build is inspected
- **THEN** it ships a valid web app manifest linked from index.html with at least one maskable icon

#### Scenario: Offline shell
- **WHEN** the service worker is registered and the network drops
- **THEN** the app shell loads from cache; data/content requests fall back to the network (or fail gracefully for cross-origin datasets)

#### Scenario: Install
- **WHEN** a user opens the app in a mobile browser
- **THEN** the app can be added to the home screen and starts full-screen with the themed status bar

### Requirement: Web-equivalent behavior on mobile
The installed PWA SHALL behave like the browser app: file-pick dataset
import, glyph/emoji rendering and the session model (state is session-scoped;
a reload wipes the canvas/journal by design) stay exactly as in the browser.

#### Scenario: File import in the PWA
- **WHEN** the user picks a dataset file inside the installed app
- **THEN** the file is read and processed the same way as in the browser

#### Scenario: Background and resume
- **WHEN** the installed app is backgrounded and re-opened without being killed
- **THEN** the running session continues unchanged
