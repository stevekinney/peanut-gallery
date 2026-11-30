---
name: migrations
description: Use this skill when changing a database schema, persisted format, data contract, or migration/recovery path.
---

# Migrations

Production rollout remains proposed and untested. Verify each stage of a migration through its readers, writers and recovery procedure.

## Trigger

Use when a schema, index, persisted event or file format, API storage contract, destructive statement, or rollback path changes.

## Inputs

Collect the current schema and migration history, application readers and writers, data volume and representative fixtures, deployment topology, compatibility window, backup/restore capability, lockfile and runtime versions, and the required recovery boundary.

## Procedure

Use the file tool for writes and directory reads. When a shell listing is necessary, use `command ls` to bypass interactive aliases. Keep unrelated reads out of write commands.

Inventory every reader, writer, index, constraint, job, and external consumer. Choose expand/migrate/contract unless evidence proves a simpler atomic change is safe. Expand adds nullable or dual-write structure; migrate backfills in bounded, resumable batches with progress and verification; contract removes old structure only after all readers and writers have moved. Treat persisted formats and destructive statements as one-way doors requiring owner confirmation of decisions.

Write a migration contract with preconditions, exact forward observations, invariants, lock/latency limits, retry and idempotency behavior, rollback or roll-forward path, and the point at which old clients stop being supported. Mark destructive contract steps with the repository's documented header convention. Add a merge-queue or old-code-against-new-schema check where the deployment topology needs it.

## Output

Return the migration packet: inventory, staged issues, SQL or format change, fixtures, backfill plan, compatibility matrix, recovery runbook, observability, and delivery boundary. Every stage names its owner, trigger, command, expected observation, and receipt location.

## Verification

Use the [delivery controls](../delivery/references/worker-charter.md#controls-for-delegated-changes) for identities transformed by a migration, values that must survive an upgrade, and point operations with an explicit work bound.

For a repeatable backfill, insert a row through the old writer between executions and read its derived value after the second run. For a transactional table rebuild, interrupt the sequence on a disposable copy at the destructive boundary, reopen it and query the old caller. Record the actual rows and the transaction boundary.

Run syntax and schema checks, representative old/new reader and writer tests, empty/small/large fixtures, idempotent retry, interrupted backfill, constraint/index behavior, and restore or recovery rehearsal where promised. Verify applied migrations are immutable, destructive statements carry the required marker, and deployment order works against the exact candidate. Record exit codes, timing and row counts without claiming production success from a local rehearsal. If the required environment is unavailable, follow the [capability fallbacks](../setup/references/platform-and-hosts.md#capability-fallbacks) and keep the affected compatibility or recovery gate open.

## Replay case

Control: an additive nullable column is expanded, old and new readers both pass, a resumable backfill is rerun safely, and contract waits for an observed reader cutover. Variant: the backfill is unbounded or the applied migration is edited; the packet stops before delivery.

## Stop

Stop for an unknown consumer, irreversible step without owner confirmation, missing backup or recovery evidence, unbounded backfill, lock risk without a measured limit, incompatible old code, or a migration that cannot be proven idempotent. Do not edit an applied migration, hide data loss, or substitute a rollback story for a tested recovery path.
