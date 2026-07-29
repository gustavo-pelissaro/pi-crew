export interface TaskDependencyReference {
	id: string;
	stepId?: string;
	dependsOn: string[];
}

/**
 * Resolve workflow step references to their generated task IDs.
 *
 * Task IDs are accepted as-is for resumed/dynamic task graphs. Any dependency
 * that resolves to neither a step nor a task is rejected before scheduling.
 */
export function resolveTaskDependencies<T extends TaskDependencyReference>(tasks: T[]): T[] {
	const taskIds = new Set(tasks.map((task) => task.id));
	const stepToTaskId = new Map<string, string>();
	for (const task of tasks) {
		if (!task.stepId) continue;
		const existing = stepToTaskId.get(task.stepId);
		if (existing && existing !== task.id) {
			throw new Error(`Duplicate workflow step id '${task.stepId}' maps to tasks '${existing}' and '${task.id}'.`);
		}
		stepToTaskId.set(task.stepId, task.id);
	}

	return tasks.map((task) => ({
		...task,
		dependsOn: task.dependsOn.map((dependency) => {
			const resolved = stepToTaskId.get(dependency) ?? (taskIds.has(dependency) ? dependency : undefined);
			if (!resolved) throw new Error(`Task '${task.id}' depends on unknown task or workflow step '${dependency}'.`);
			return resolved;
		}),
	}));
}
