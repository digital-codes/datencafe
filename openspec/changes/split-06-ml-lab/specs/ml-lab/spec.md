# Spec Delta

## Purpose

Defines the machine-learning teaching lab in datencafe: demonstrations of
fundamental ML algorithms that run in the browser without TensorFlow, and that
make the individual training steps and their computational cost/time budget
visible to learners.

## ADDED Requirements

### Requirement: ML demos without TensorFlow
The application SHALL provide the ML teaching demonstrations — k-nearest
neighbours, linear (and logistic) regression, k-means, and a small shape
classifier — without using TensorFlow.js.

#### Scenario: Algorithms available
- **WHEN** the learner opens the ML lab
- **THEN** the kNN, regression, k-means and shape-classifier demos are available

#### Scenario: No TensorFlow dependency
- **WHEN** the runtime dependency manifest and bundles are inspected
- **THEN** no `@tensorflow/*` package is present or loaded

### Requirement: Step-wise, timed training
Each training demonstration SHALL expose the individual steps of the pipeline
(for example data generation, forward pass, weight update, epoch and
evaluation) and SHALL report, per step, a timing/cost measure so learners can
see the computational budget rather than only the final result.

#### Scenario: Per-step timing shown
- **WHEN** the learner runs a training demo
- **THEN** the duration (and, where meaningful, an operation/iteration count) of each step is displayed

#### Scenario: Live progress
- **WHEN** training runs over multiple epochs
- **THEN** progress (epoch, loss, accuracy) updates live with the elapsed time

#### Scenario: Cost comparison
- **WHEN** the learner runs a "quick" and a "normal" workload
- **THEN** the difference in time budget between the two is visible

### Requirement: Compute backend selection
The computation SHALL run in the browser and SHALL use WebGPU when the platform
provides it, otherwise falling back to a WebAssembly (WASM) backend; the two
SHALL produce equivalent results within a stated tolerance.

#### Scenario: GPU available
- **WHEN** the browser supports WebGPU
- **THEN** the compute-heavy steps run on the WebGPU backend and report that backend

#### Scenario: No GPU
- **WHEN** WebGPU is unavailable
- **THEN** the same demos run on the WASM fallback and complete without error

#### Scenario: Result equivalence
- **WHEN** the same input runs on both backends
- **THEN** the outputs agree within a stated numeric tolerance

### Requirement: Image preprocessing without TensorFlow
Image preparation used by the sketch and camera inputs (grayscale, resize,
normalise) SHALL be performed without TensorFlow.js, using browser canvas /
in-house conversion code.

#### Scenario: Sketch input prepared
- **WHEN** the learner draws on the canvas and submits it to the classifier
- **THEN** the image is grayscaled, resized and normalised without TensorFlow.js

#### Scenario: Camera input prepared
- **WHEN** the camera input is used
- **THEN** the frame is prepared for the model without TensorFlow.js

### Requirement: Model and data export
The ML demos SHALL allow exporting the generated training data and the trained
model in an in-house, documented format, and SHALL be able to reload them.

#### Scenario: Export training data
- **WHEN** the learner requests the training data
- **THEN** it is offered as a file in the documented in-house format

#### Scenario: Export model
- **WHEN** the learner requests the trained model
- **THEN** it is offered as a file in the documented in-house format and can be reloaded to reproduce predictions
