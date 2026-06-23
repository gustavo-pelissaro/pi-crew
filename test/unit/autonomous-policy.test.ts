import test from "node:test";
import assert from "node:assert/strict";
import { appendAutonomousPolicy, buildAutonomousPolicy, detectTeamIntent } from "../../src/extension/autonomous-policy.ts";

test("detectTeamIntent detects default, custom, and task-list signals", () => {
	assert.deepEqual(detectTeamIntent("autoteam refactor this"), ["implementation"]);
	assert.deepEqual(detectTeamIntent("please swarm this", { magicKeywords: { custom: ["swarm"] } }), ["custom"]);
	assert.deepEqual(detectTeamIntent("Hãy thực hiện các task sau:\n- sửa config parser\n- thêm test\n- cập nhật docs"), ["taskList"]);
});

test("detectTeamIntent handles docs-only task-list bullets", () => {
	assert.deepEqual(detectTeamIntent("- docs cho API\n- docs cho CLI\n- docs cho config"), ["taskList"]);
});

test("buildAutonomousPolicy contains routing guidance", () => {
	const policy = buildAutonomousPolicy("review-team this diff", { preferAsyncForLongTasks: true });
	assert.match(policy, /pi-crew Delegation Policy/);
	assert.match(policy, /team='review'/);
	assert.match(policy, /review/);
	assert.match(policy, /Decision Table/);
	assert.match(policy, /Conflict-safe task splitting/);
	assert.match(policy, /prefer async/);
});

test("appendAutonomousPolicy appends to system prompt", () => {
	const prompt = appendAutonomousPolicy("base", "quick fix bug");
	assert.match(prompt, /^base/);
	assert.match(prompt, /fastFix/);
});

test("buildAutonomousPolicy contains the new discipline rules (cwd, exploration, failure, skill-first, multi-repo)", () => {
	const policy = buildAutonomousPolicy("autoteam implement the refund lifecycle");
	assert.match(policy, /cwd-restricted/);
	assert.match(policy, /EXPLORATION reads/);
	assert.match(policy, /composer-2\.5:fast/);
	assert.match(policy, /NEVER silently take the work back/);
	assert.match(policy, /skill-first bootstrap/);
	assert.match(policy, /Multi-repo work with disjoint/);
});

test("buildAutonomousPolicy contains model & security routing rules", () => {
	const policy = buildAutonomousPolicy("autoteam implement payments");
	assert.match(policy, /GPT 5\.5 plans first/);
	assert.match(policy, /MUST review\. Not optional/);
	assert.match(policy, /Composer workers run thinking/);
});

test("buildAutonomousPolicy has no placeholder leaks and stays within prompt budget", () => {
	const policy = buildAutonomousPolicy("review-team this diff", { preferAsyncForLongTasks: true });
	assert.ok(!policy.includes("undefined"), "policy must not leak 'undefined'");
	assert.ok(!policy.includes("[object"), "policy must not leak '[object'");
	assert.ok(!policy.includes("NaN"), "policy must not leak 'NaN'");
	assert.ok(policy.length < 8000, `policy too long: ${policy.length}`);
});

test("buildAutonomousPolicy reflects each autonomy profile and keeps new rules", () => {
	for (const profile of ["manual", "suggested", "assisted", "aggressive"] as const) {
		const policy = buildAutonomousPolicy("autoteam refactor", { profile });
		assert.match(policy, new RegExp(`Autonomy profile: ${profile}\\.`));
		assert.match(policy, /cwd-restricted/);
		assert.match(policy, /EXPLORATION reads/);
	}
});

test("buildAutonomousPolicy surfaces detected intents (taskList) and is unaffected by new rules", () => {
	const policy = buildAutonomousPolicy("Hãy thực hiện các task sau:\n- sửa config\n- thêm test\n- cập nhật docs");
	assert.match(policy, /Detected pi-crew routing signals/);
	assert.match(policy, /taskList/);
});

test("appendAutonomousPolicy includes new discipline rules end-to-end", () => {
	const prompt = appendAutonomousPolicy("base system prompt", "autoteam implement the lifecycle");
	assert.match(prompt, /^base system prompt/);
	assert.match(prompt, /cwd-restricted/);
	assert.match(prompt, /MUST review\. Not optional/);
});
