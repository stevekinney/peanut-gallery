---
name: migrations
description: Use when a change alters a database schema, an index, a persisted file or event format, a stored data contract, or a rollback path. Plans the change in stages that old and new code can both run against, and names the check that proves each stage.
---

# Migrations

Stored data outlives the code that wrote it. A migration is safe when every reader and writer works at every stage, and when the way back has been rehearsed rather than described.

## Trigger

Use when a schema, index, persisted event or file format, storage contract, destructive statement or rollback path changes.

## Inputs

Collect the current schema and migration history, every reader and writer, the data volume with representative fixtures, how the application is deployed, how long old and new code run side by side, what backup and restore exist, and the recovery the owner requires.

## Procedure

List every reader, writer, index, constraint, job and outside consumer of the data.

Choose **expand, migrate, contract** unless the evidence shows one atomic change is safe:

- **expand**: add the new structure as nullable or dual-written, so old code keeps working;
- **migrate**: backfill in bounded, resumable batches that report progress and can be verified;
- **contract**: remove the old structure only after every reader and writer has moved.

A persisted format and a destructive statement are one-way doors. Ask the owner to confirm them.

Write the migration contract: preconditions, the exact observation expected after each step, invariants, limits on locking and latency, how a retry behaves, the rollback or roll-forward path, and the point at which old clients stop being supported. Mark destructive steps the way the repository's conventions require. Where old code can run against the new schema during a deploy, add a check that runs it that way.

## Output

Return the migration packet: the inventory, the staged issues, the schema or format change, fixtures, the backfill plan, a compatibility matrix, a recovery runbook, what to watch during rollout, and the delivery boundary. Every stage names its owner, trigger, command, expected observation and where its receipt is kept.

## Verification

Run syntax and schema checks; old and new readers and writers against each stage; empty, small and large fixtures; a retried step; an interrupted backfill; constraint and index behavior; and a restore rehearsal where recovery is promised. Confirm that already-applied migrations are unchanged and that the deployment order works against the exact candidate. Record exit codes, timings and row counts.

Two checks catch what the usual tests miss:

- **A repeatable backfill**: insert a row through the old writer between two runs, then read its derived value after the second run.
- **A transactional table rebuild**: on a disposable copy, interrupt the sequence at the destructive step, reopen the database and query through the old caller. Record the rows and the transaction boundary.

Use the [controls for delegated changes](../delivery/references/worker-charter.md#controls-for-delegated-changes) for identities a migration transforms, values that must survive an upgrade, and operations with a bound on work.

A local rehearsal is not production evidence; say which it was. If a required environment is unavailable, keep that compatibility or recovery check open and say so.

## Stop

Stop for an unknown consumer, an irreversible step the owner has not confirmed, missing backup or recovery evidence, an unbounded backfill, a locking risk with no measured limit, old code that cannot run against the new schema, or a step that cannot be shown safe to retry. Do not edit an applied migration, hide data loss, or offer a rollback description in place of a tested recovery.
