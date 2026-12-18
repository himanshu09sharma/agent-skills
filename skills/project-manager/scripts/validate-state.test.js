'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { deriveReportMetrics, migrateState, renderReportMetrics, validateState } = require('./validate-state');

const SPEC_KEY = '001-example:T001';

function packet() {
  return {
    taskId: 'T001',
    objective: 'Implement the approved example task',
    acceptanceCriteria: ['The requested behavior is observable'],
    allowedFiles: ['src/example.js'],
    frozenInterfaces: [],
    requiredTests: ['Unit test for the requested behavior'],
    validationCommands: ['node --test'],
    dependencies: [],
    hardeningItems: [],
    budget: { maker: 400, checker: 200 },
    validatedAt: '2026-08-31T12:00:00Z',
    validatedBy: 'project-manager',
  };
}

function session(role, overrides = {}) {
  return {
    sessionId: `${role}-1`,
    role,
    profile: role === 'maker' ? 'backend-maker' : 'test-checker',
    budget: role === 'maker' ? 400 : 200,
    observedTokens: role === 'maker' ? 200 : 50,
    turns: 2,
    result: role === 'maker' ? 'COMPLETE' : 'PASS',
    changedFiles: role === 'maker' ? ['src/example.js'] : [],
    commands: ['node --test'],
    evidence: [`${role} evidence`],
    ...overrides,
  };
}

function validState() {
  return {
    schemaVersion: 2,
    tokenCap: 1000,
    observedUsage: { maker: 200, checker: 50 },
    unknownUsageMarkers: [],
    tasks: {
      T001: {
        specKey: SPEC_KEY,
        status: 'Done',
        lifecycleOwner: 'project-manager',
        packet: packet(),
        sessions: [session('maker'), session('checker')],
        incidents: [],
        checkerEvidence: ['checker evidence'],
        checkResult: 'PASS',
      },
    },
  };
}

test('accepts a valid v2 state', () => {
  assert.deepEqual(validateState(validState()), []);
});

test('rejects dispatch without a validated task packet', () => {
  const state = validState();
  state.tasks.T001.status = 'Making';
  state.tasks.T001.packet.validatedAt = null;

  assert.match(validateState(state).join('\n'), /validated packet/i);

  state.tasks.T001.status = 'Blocked';
  state.tasks.T001.packet = null;
  assert.match(validateState(state).join('\n'), /validated packet/i);
});

test('rejects Done after an evidence-free checker PASS', () => {
  const state = validState();
  state.tasks.T001.sessions[1].commands = [];
  state.tasks.T001.sessions[1].evidence = [];
  state.tasks.T001.checkerEvidence = [];

  assert.match(validateState(state).join('\n'), /checker evidence/i);
});

test('rejects maker edits to lifecycle-owned artifacts or monday operations', () => {
  const state = validState();
  state.tasks.T001.sessions[0].changedFiles.push('specs/001-example/tasks.md');
  state.tasks.T001.sessions[0].mondayOperations = ['set Done'];

  const errors = validateState(state).join('\n');
  assert.match(errors, /lifecycle-owned/i);
  assert.match(errors, /monday/i);
});

test('keeps exact terminal usage exact when it is observed at the 75 percent boundary', () => {
  const state = validState();
  state.tasks.T001.sessions[0].observedTokens = 300;
  state.observedUsage.maker = 300;

  assert.deepEqual(validateState(state), []);
});

test('reconciles aggregate usage and unknown markers from session records', () => {
  const state = validState();
  state.tasks.T001.sessions[0].observedTokens = 'unknown';

  let errors = validateState(state).join('\n');
  assert.match(errors, /observedUsage\.maker/i);
  assert.match(errors, /unknownUsageMarkers/i);

  state.observedUsage.maker = 0;
  state.unknownUsageMarkers = [`${SPEC_KEY}:maker-1`];
  assert.deepEqual(validateState(state), []);
});

test('derives the report arithmetic from sessions instead of prose calculations', () => {
  const state = validState();
  const metrics = deriveReportMetrics(state);

  assert.deepEqual(metrics.aggregate, {
    makerAllocation: 400,
    checkerAllocation: 200,
    totalAllocation: 600,
    makerObserved: 200,
    checkerObserved: 50,
    totalObserved: 250,
    unknownSessions: 0,
  });
  assert.match(renderReportMetrics(state), /001-example:T001.*400.*200.*200.*50.*250/);
});

test('rejects duplicate Spec Keys, overlapping makers, and reused checker identity', () => {
  const state = validState();
  state.tasks.T001.sessions[1].sessionId = 'maker-1';
  state.tasks.T001.sessions[1].profile = 'backend-maker';
  state.tasks.T001.status = 'Making';
  state.tasks.T002 = {
    ...structuredClone(state.tasks.T001),
    status: 'Making',
  };

  const errors = validateState(state).join('\n');
  assert.match(errors, /duplicate Spec Key/i);
  assert.match(errors, /one task may be Making/i);
  assert.match(errors, /distinct session/i);
  assert.match(errors, /distinct profile/i);
});

test('rejects allocations over cap and estimated usage while allowing unknown usage', () => {
  const state = validState();
  state.tasks.T001.sessions[0].budget = 900;
  state.tasks.T001.sessions[1].budget = 200;
  state.tasks.T001.sessions[0].observedTokens = '~300 estimated';

  const errors = validateState(state).join('\n');
  assert.match(errors, /token cap/i);
  assert.match(errors, /observedTokens/i);

  state.tasks.T001.sessions[0].budget = 400;
  state.tasks.T001.sessions[1].budget = 200;
  state.tasks.T001.sessions[0].observedTokens = 'unknown';
  state.observedUsage.maker = 0;
  state.unknownUsageMarkers = [`${SPEC_KEY}:maker-1`];
  assert.deepEqual(validateState(state), []);
});

test('migrates v1 additively without fabricating sessions', () => {
  const original = {
    schemaVersion: 1,
    tokenCap: 1000,
    customField: { preserve: true },
    tasks: {
      T001: {
        specKey: SPEC_KEY,
        status: 'Done',
        checkResult: 'PASS',
        evidence: ['legacy checker evidence'],
      },
      T002: {
        specKey: '001-example:T002',
        status: 'Ready',
      },
    },
  };

  const migrated = migrateState(original, '2026-08-31T12:00:00Z');

  assert.equal(migrated.schemaVersion, 2);
  assert.deepEqual(migrated.customField, { preserve: true });
  assert.equal(migrated.tasks.T001.legacyAccepted, true);
  assert.deepEqual(migrated.tasks.T001.checkerEvidence, ['legacy checker evidence']);
  assert.deepEqual(migrated.tasks.T001.sessions, []);
  assert.equal(migrated.tasks.T002.packet, null);
  migrated.tasks.T002.status = 'Making';
  assert.match(validateState(migrated).join('\n'), /T002.*validated packet/i);
  assert.equal(original.schemaVersion, 1);
});

test('backfills derived usage fields in compatible v2 state', () => {
  const original = validState();
  delete original.observedUsage;
  delete original.unknownUsageMarkers;

  const migrated = migrateState(original);

  assert.deepEqual(migrated.observedUsage, { maker: 200, checker: 50 });
  assert.deepEqual(migrated.unknownUsageMarkers, []);
  assert.equal(migrated.tasks.T001.sessions.length, 2);
  assert.equal(original.observedUsage, undefined);
});
