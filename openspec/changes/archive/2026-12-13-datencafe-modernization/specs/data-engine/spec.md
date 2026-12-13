# Spec Delta

## Purpose

Defines the data-processing core of datencafe: the tabular operations exposed
by nodes and the schema information that flows between them, implemented on the
in-house dflib DataFrame and dfConverters conversions instead of danfojs and
TensorFlow.js.

## ADDED Requirements

### Requirement: DataFrame operations
The data engine SHALL provide the tabular operations used by the pipeline nodes
— load, select rows/columns/cells, add/rename/drop columns, add rows, group,
join, scalar math and statistics — on a single in-house DataFrame type.

#### Scenario: Basic selection and maths
- **WHEN** a node applies a column selection, row filter or scalar math operation
- **THEN** the result is a DataFrame with the expected columns, rows and computed values

#### Scenario: Join two frames
- **WHEN** a join node receives two frames and a key selection
- **THEN** the result combines the frames according to the chosen join mode and key

#### Scenario: Type inference
- **WHEN** a DataFrame is constructed from raw rows
- **THEN** each column's dtype is inferred and reported

### Requirement: Tensor and image conversion
The data engine SHALL convert between DataFrame and tensor data and between
tensor data and images, without requiring the full TensorFlow.js runtime for
conversion-only workflows.

#### Scenario: DataFrame to tensor and back
- **WHEN** a DataFrame is converted to a tensor and that tensor is converted back
- **THEN** the values and column names round-trip correctly

#### Scenario: No-ML build
- **WHEN** the app is built without any ML nodes enabled
- **THEN** the TensorFlow.js runtime is not part of the loaded bundle

### Requirement: Schema propagation between nodes
Each node SHALL advertise the schema of its outputs (per port: column names and
types), and this schema SHALL propagate along edges so downstream nodes can
configure themselves before data is produced.

#### Scenario: Downstream pre-configuration
- **WHEN** an upstream node publishes a schema
- **THEN** a connected downstream node receives it and prepares its options without needing the data

#### Scenario: Schema change
- **WHEN** an upstream schema changes (columns or types differ from the last known schema)
- **THEN** the downstream node is notified and reconfigures while preserving still-valid user choices

### Requirement: Mapping third-party usage to in-house types
All node operations previously expressed against danfojs or TensorFlow.js SHALL
be expressed against dflib/dfConverters, and any missing capability SHALL be
added to those libraries rather than reintroducing the heavier dependency.

#### Scenario: Parity check
- **WHEN** a node that previously used danfojs is exercised with equivalent input
- **THEN** it produces equivalent output using dflib

#### Scenario: Missing capability
- **WHEN** a required operation is not yet available in dflib
- **THEN** it is implemented and tested in dflib and consumed from datencafe
