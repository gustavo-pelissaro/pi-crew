import test from "node:test";
import assert from "node:assert/strict";
import type { TeamTaskState } from "../../src/state/types.ts";
import type { TeamConfig } from "../../src/teams/team-config.ts";
import { cancelTaskSubtree, failTaskAndBlockChildren, getReadyTasks, markTaskDone, markTaskRunning, refreshTaskGraphQueues, taskGraphSnapshot } from "../../src/runtime/task-graph-scheduler.ts";
import { createTasksFromWorkflow } from "../../src/state/state-store.ts";
import { allWorkflows, discoverWorkflows } from "../../src/workflows/discover-workflows.ts";

function task(id: string, stepId: string, dependsOn: string[] = [], children: string[] = []): TeamTaskState {
	return {
		id,
		runId: "run_1",
		stepId,
		role: "executor",
		agent: "executor",
		title: stepId,
		status: "queued",
		dependsOn,
		cwd: "/repo",
		graph: { taskId: id, dependencies: dependsOn, children, queue: dependsOn.length ? "blocked" : "ready" },
	};
}

function sampleTasks(): TeamTaskState[] {
	return [
		task("01_a", "a", [], ["02_b", "03_c"]),
		task("02_b", "b", ["a"], ["04_d"]),
		task("03_c", "c", ["a"]),
		task("04_d", "d", ["b"]),
	];
}

test("task graph scheduler exposes ready queue and advances dependencies", () => {
	let tasks = refreshTaskGraphQueues(sampleTasks());
	assert.deepEqual(taskGraphSnapshot(tasks).ready, ["01_a"]);
	tasks = markTaskRunning(tasks, "01_a");
	assert.deepEqual(taskGraphSnapshot(tasks).running, ["01_a"]);
	tasks = markTaskDone(tasks, "01_a");
	assert.deepEqual(getReadyTasks(tasks, 10).map((item) => item.id), ["02_b", "03_c"]);
	tasks = markTaskDone(tasks, "02_b");
	assert.deepEqual(getReadyTasks(tasks, 10).map((item) => item.id), ["03_c", "04_d"]);
});

test("task graph scheduler can cancel a subtree", () => {
	const tasks = cancelTaskSubtree(sampleTasks(), "02_b", "stop branch");
	const byId = new Map(tasks.map((item) => [item.id, item]));
	assert.equal(byId.get("01_a")?.status, "queued");
	assert.equal(byId.get("02_b")?.status, "cancelled");
	assert.equal(byId.get("04_d")?.status, "cancelled");
	assert.equal(byId.get("03_c")?.status, "queued");
});

test("task graph scheduler fails parent and skips queued descendants", () => {
	const tasks = failTaskAndBlockChildren(sampleTasks(), "01_a", "boom");
	const byId = new Map(tasks.map((item) => [item.id, item]));
	assert.equal(byId.get("01_a")?.status, "failed");
	assert.equal(byId.get("02_b")?.status, "skipped");
	assert.equal(byId.get("03_c")?.status, "skipped");
	assert.equal(byId.get("04_d")?.status, "skipped");
});

function builtinWorkflowTasks(name: "review" | "fast-fix"): TeamTaskState[] {
	const workflow = allWorkflows(discoverWorkflows(process.cwd())).find((candidate) => candidate.name === name);
	assert.ok(workflow, `Expected builtin ${name} workflow`);
	const roles = [...new Set(workflow.steps.map((step) => step.role))].map((role) => ({ name: role, agent: role }));
	const team: TeamConfig = { name, description: name, source: "builtin", filePath: "test", roles };
	return createTasksFromWorkflow("run_ordering", workflow, team, process.cwd());
}

function completeSteps(tasks: TeamTaskState[], stepIds: string[]): TeamTaskState[] {
	const completed = new Set(stepIds);
	return refreshTaskGraphQueues(tasks.map((item) => completed.has(item.stepId ?? "") ? { ...item, status: "completed" as const } : item));
}

test("review workflow does not launch verifier from a stale dependency snapshot", () => {
	let tasks = builtinWorkflowTasks("review");
	assert.deepEqual(getReadyTasks(tasks, 10).map((item) => item.stepId), ["explore"]);
	tasks = completeSteps(tasks, ["explore"]);
	assert.deepEqual(getReadyTasks(tasks, 10).map((item) => item.stepId), ["code-review", "security-review"]);
	tasks = completeSteps(tasks, ["code-review", "security-review"]);
	assert.deepEqual(getReadyTasks(tasks, 10).map((item) => item.stepId), ["verify"]);
});

test("fast-fix workflow waits for execute before launching verifier", () => {
	let tasks = builtinWorkflowTasks("fast-fix");
	assert.deepEqual(getReadyTasks(tasks, 10).map((item) => item.stepId), ["explore"]);
	tasks = completeSteps(tasks, ["explore"]);
	assert.deepEqual(getReadyTasks(tasks, 10).map((item) => item.stepId), ["execute"]);
	tasks = completeSteps(tasks, ["execute"]);
	assert.deepEqual(getReadyTasks(tasks, 10).map((item) => item.stepId), ["verify"]);
});

test("task graph scheduler rejects an unknown dependency instead of treating it as ready", () => {
	assert.throws(
		() => refreshTaskGraphQueues([task("01_verify", "verify", ["missing-step"])]),
		/depends on unknown task or workflow step 'missing-step'/,
	);
});
