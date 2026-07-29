# 0009 Strict Workflow Dependencies and Verifier Closeout

Date: 2026-07-29

## Status

Accepted

## Context

Workflow files express `dependsOn` with step IDs, while durable tasks use generated task IDs. The queue scheduler could translate those references, but the DAG wave planner consumed the unresolved values and silently ignored unknown dependencies. Review and fast-fix verifiers could therefore launch against stale predecessor output.

A separate closeout gap treated verifier output that matched the expected format as successful even when the exact contract marker was `FAIL:`. Invalid verifier output-validation metadata also only raised attention, allowing policy to close out an otherwise completed task set.

## Decision

Normalize every task dependency through one shared step-ID/task-ID resolver before queue scheduling and DAG planning. Reject any dependency that resolves to neither a workflow step nor a task ID.

Treat verifier `FAIL:` and `BLOCKED:` markers, plus verifier `output-validation.valid=false`, as unsatisfied verification evidence. Prefer the exact structured `submit_result.structuredData.verifierOutcome` field when it is present; otherwise use only the explicit line-start verifier contract markers. Policy must block closeout when that evidence is unsatisfied.

## Alternatives Considered

1. Keep separate step-ID translation in each scheduler. Rejected because the planner and queue can drift again.
2. Ignore unknown dependencies for backward compatibility. Rejected because it converts malformed graphs into prematurely ready tasks.
3. Infer verification failure from arbitrary prose. Rejected because broad semantic parsing is ambiguous and unstable.
4. Add fields to the persisted task schema. Rejected because existing verification evidence and metadata artifacts carry the decision without a state migration.

## Consequences

Positive:
- Review and fast-fix verifiers wait for the generated task IDs of all predecessors.
- Malformed dependency graphs fail early and visibly.
- Failed or invalid verifier output cannot become completed-success closeout.
- Structured yield metadata can provide an unambiguous verifier outcome.

Tradeoffs:
- Previously tolerated graphs with dangling dependency references now fail validation.
- Verifier integrations must emit `PASS:`, `FAIL:`, or `BLOCKED:` (or the structured `verifierOutcome` field) to satisfy the output contract.
