#!/usr/bin/env node
'use strict';

const fs = require('node:fs');

const DISPATCHED_STATUSES = new Set(['Making', 'Checking', 'Rework', 'Done']);
const STATUSES = new Set(['Planned', 'Ready', 'Making', 'Checking', 'Rework', 'Done', 'Blocked', 'Stale']);
const RESULTS = new Set(['COMPLETE', 'PASS', 'FAIL', 'BLOCKED', 'BUDGET_AT_RISK']);

function taskEntries(state) {
  if (Array.isArray(state.tasks)) return state.tasks.map((task, index) => [task.taskId || String(index), task]);
  if (state.tasks && typeof state.tasks === 'object') return Object.entries(state.tasks);
  return [];
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value, allowEmpty = true) {
  return Array.isArray(value) && (allowEmpty || value.length > 0) && value.every(isNonEmptyString);
}

function isLifecyclePath(file) {
  return /(^|\/)tasks\.md$/.test(file) || /(^|\/)\.specify\/project-manager\/state\.json$/.test(file);
}

function validatePacket(packet, label, errors) {
  if (!packet || typeof packet !== 'object') {
    errors.push(`${label} requires a validated packet before dispatch`);
    return;
  }

  if (!isNonEmptyString(packet.validatedAt) || packet.validatedBy !== 'project-manager') {
    errors.push(`${label} requires a validated packet owned by project-manager`);
  }
  for (const field of ['taskId', 'objective']) {
    if (!isNonEmptyString(packet[field])) errors.push(`${label} packet.${field} must be a non-empty string`);
  }
  for (const field of ['acceptanceCriteria', 'allowedFiles', 'validationCommands']) {
    if (!isStringArray(packet[field], false)) errors.push(`${label} packet.${field} must contain at least one entry`);
  }
  for (const field of ['frozenInterfaces', 'requiredTests', 'dependencies', 'hardeningItems']) {
    if (!isStringArray(packet[field])) errors.push(`${label} packet.${field} must be an array of strings`);
  }
  if (!packet.budget || !Number.isInteger(packet.budget.maker) || packet.budget.maker <= 0 ||
      !Number.isInteger(packet.budget.checker) || packet.budget.checker <= 0) {
    errors.push(`${label} packet.budget requires positive integer maker and checker allocations`);
  }
}

function validateSession(session, label, errors) {
  if (!session || typeof session !== 'object') {
    errors.push(`${label} session must be an object`);
    return;
  }
  if (!isNonEmptyString(session.sessionId)) errors.push(`${label} sessionId is required`);
  if (!['maker', 'checker'].includes(session.role)) errors.push(`${label} role must be maker or checker`);
  if (!isNonEmptyString(session.profile)) errors.push(`${label} profile is required`);
  if (!Number.isInteger(session.budget) || session.budget <= 0) errors.push(`${label} budget must be a positive integer`);
  if (!RESULTS.has(session.result)) errors.push(`${label} result is invalid`);

  const usage = session.observedTokens;
  if (usage !== 'unknown' && !(Number.isInteger(usage) && usage >= 0)) {
    errors.push(`${label} observedTokens must be an exact non-negative integer or unknown`);
  } else if (Number.isInteger(usage) && Number.isInteger(session.budget)) {
    if (usage > session.budget) errors.push(`${label} observedTokens exceeds its budget`);
  }

  for (const field of ['changedFiles', 'commands', 'evidence']) {
    if (!isStringArray(session[field])) errors.push(`${label} ${field} must be an array of strings`);
  }

  if (session.role === 'maker') {
    const forbidden = Array.isArray(session.changedFiles) ? session.changedFiles.filter(isLifecyclePath) : [];
    if (forbidden.length) errors.push(`${label} maker changed lifecycle-owned artifacts: ${forbidden.join(', ')}`);
    if (Array.isArray(session.mondayOperations) && session.mondayOperations.length) {
      errors.push(`${label} maker recorded unauthorized monday operations`);
    }
  }
}

function deriveReportMetrics(state) {
  const aggregate = {
    makerAllocation: 0,
    checkerAllocation: 0,
    totalAllocation: 0,
    makerObserved: 0,
    checkerObserved: 0,
    totalObserved: 0,
    unknownSessions: 0,
  };
  const tasks = taskEntries(state).map(([taskId, task]) => {
    const roles = {
      maker: { allocation: 0, observed: 0, unknownSessions: 0 },
      checker: { allocation: 0, observed: 0, unknownSessions: 0 },
    };
    const sessions = Array.isArray(task?.sessions) ? task.sessions : [];
    if (sessions.length) {
      for (const session of sessions) {
        if (!roles[session?.role]) continue;
        if (Number.isInteger(session.budget)) roles[session.role].allocation += session.budget;
        if (Number.isInteger(session.observedTokens)) roles[session.role].observed += session.observedTokens;
        else if (session.observedTokens === 'unknown') roles[session.role].unknownSessions += 1;
      }
    } else if (task?.packet?.budget) {
      if (Number.isInteger(task.packet.budget.maker)) roles.maker.allocation = task.packet.budget.maker;
      if (Number.isInteger(task.packet.budget.checker)) roles.checker.allocation = task.packet.budget.checker;
    }
    for (const role of ['maker', 'checker']) {
      aggregate[`${role}Allocation`] += roles[role].allocation;
      aggregate[`${role}Observed`] += roles[role].observed;
      aggregate.unknownSessions += roles[role].unknownSessions;
    }
    return { taskId, specKey: task?.specKey || taskId, ...roles };
  });
  aggregate.totalAllocation = aggregate.makerAllocation + aggregate.checkerAllocation;
  aggregate.totalObserved = aggregate.makerObserved + aggregate.checkerObserved;
  return { tasks, aggregate };
}

function displayObserved(role) {
  if (!role.unknownSessions) return String(role.observed);
  if (!role.observed) return `unknown (${role.unknownSessions})`;
  return `${role.observed} known + ${role.unknownSessions} unknown`;
}

function renderReportMetrics(state) {
  const metrics = deriveReportMetrics(state);
  const rows = metrics.tasks.map((task) => {
    const unknown = task.maker.unknownSessions + task.checker.unknownSessions;
    const total = unknown ? `${task.maker.observed + task.checker.observed} known + ${unknown} unknown` : String(task.maker.observed + task.checker.observed);
    return `| \`${task.specKey}\` | ${task.maker.allocation} | ${displayObserved(task.maker)} | ${task.checker.allocation} | ${displayObserved(task.checker)} | ${total} |`;
  });
  return [
    '<!-- project-manager-metrics:start -->',
    '## Deterministic delivery metrics',
    '',
    '| Spec Key | Maker allocation | Maker observed | Checker allocation | Checker observed | Total observed |',
    '|---|---:|---:|---:|---:|---:|',
    ...rows,
    '',
    `Allocated: maker ${metrics.aggregate.makerAllocation}, checker ${metrics.aggregate.checkerAllocation}, total ${metrics.aggregate.totalAllocation}.`,
    `Observed: maker ${metrics.aggregate.makerObserved}, checker ${metrics.aggregate.checkerObserved}, total known ${metrics.aggregate.totalObserved}; unknown sessions ${metrics.aggregate.unknownSessions}.`,
    '<!-- project-manager-metrics:end -->',
    '',
  ].join('\n');
}

function validateState(state) {
  const errors = [];
  if (!state || typeof state !== 'object' || Array.isArray(state)) return ['state must be a JSON object'];
  if (state.schemaVersion !== 2) errors.push('schemaVersion must be 2; migrate compatible v1 state before dispatch');
  if (!Number.isInteger(state.tokenCap) || state.tokenCap <= 0) errors.push('tokenCap must be a positive integer');

  const tasks = taskEntries(state);
  if (!tasks.length) errors.push('tasks must contain at least one task');
  const specKeys = new Set();
  let making = 0;
  let allocated = 0;

  for (const [taskId, task] of tasks) {
    const label = `task ${taskId}`;
    if (!task || typeof task !== 'object') {
      errors.push(`${label} must be an object`);
      continue;
    }
    if (!isNonEmptyString(task.specKey)) errors.push(`${label} specKey is required`);
    else if (specKeys.has(task.specKey)) errors.push(`${label} has duplicate Spec Key ${task.specKey}`);
    else specKeys.add(task.specKey);
    if (!STATUSES.has(task.status)) errors.push(`${label} status is invalid`);
    if (task.status === 'Making') making += 1;
    if (task.lifecycleOwner !== 'project-manager') errors.push(`${label} lifecycleOwner must be project-manager`);
    if (!Array.isArray(task.incidents)) errors.push(`${label} incidents must be an array`);
    if (!Array.isArray(task.checkerEvidence)) errors.push(`${label} checkerEvidence must be an array`);

    const legacyAccepted = task.legacyAccepted === true && task.status === 'Done' &&
      state.migration?.fromSchemaVersion === 1;
    if (legacyAccepted) {
      if (task.checkResult !== 'PASS' || !isStringArray(task.checkerEvidence, false)) {
        errors.push(`${label} legacy acceptance requires prior PASS evidence`);
      }
      allocated += (Number.isInteger(task.makerBudget) ? task.makerBudget : 0) +
        (Number.isInteger(task.checkerBudget) ? task.checkerBudget : 0);
      continue;
    }

    if (task.packet !== null && task.packet !== undefined) validatePacket(task.packet, label, errors);
    else if (DISPATCHED_STATUSES.has(task.status) || (Array.isArray(task.sessions) && task.sessions.length)) {
      validatePacket(task.packet, label, errors);
    }

    if (!Array.isArray(task.sessions)) {
      errors.push(`${label} sessions must be an array`);
      continue;
    }
    task.sessions.forEach((session, index) => validateSession(session, `${label} session ${index + 1}`, errors));

    if (task.sessions.length) allocated += task.sessions.reduce((sum, session) => sum + (Number.isInteger(session?.budget) ? session.budget : 0), 0);
    else if (task.packet?.budget) allocated += task.packet.budget.maker + task.packet.budget.checker;

    const makers = task.sessions.filter((session) => session?.role === 'maker');
    const checkers = task.sessions.filter((session) => session?.role === 'checker');
    const maker = makers.at(-1);
    const checker = checkers.at(-1);
    if (maker && checker && maker.sessionId === checker.sessionId) {
      errors.push(`${label} maker and checker require a distinct session`);
    }
    if (maker && checker && maker.profile === checker.profile) {
      errors.push(`${label} maker and checker require a distinct profile`);
    }

    if (task.status === 'Done') {
      if (task.checkResult !== 'PASS' || checker?.result !== 'PASS' ||
          !isStringArray(task.checkerEvidence, false) || !isStringArray(checker?.commands, false) ||
          !isStringArray(checker?.evidence, false)) {
        errors.push(`${label} Done requires checker evidence, commands, and PASS`);
      }
      if (!maker || !checker) {
        errors.push(`${label} maker and checker require a distinct session`);
        errors.push(`${label} maker and checker require a distinct profile`);
      }
    }
  }

  if (making > 1) errors.push('only one task may be Making at a time');
  if (Number.isInteger(state.tokenCap) && allocated > state.tokenCap) {
    errors.push(`delegated allocations ${allocated} exceed token cap ${state.tokenCap}`);
  }

  const metrics = deriveReportMetrics(state);
  if (!state.observedUsage || state.observedUsage.maker !== metrics.aggregate.makerObserved ||
      state.observedUsage.checker !== metrics.aggregate.checkerObserved) {
    errors.push(`observedUsage.maker/checker must equal exact session totals ${metrics.aggregate.makerObserved}/${metrics.aggregate.checkerObserved}`);
  }
  const expectedUnknown = tasks.flatMap(([, task]) => (Array.isArray(task?.sessions) ? task.sessions : [])
    .filter((session) => session?.observedTokens === 'unknown')
    .map((session) => `${task.specKey}:${session.sessionId}`)).sort();
  const actualUnknown = Array.isArray(state.unknownUsageMarkers) ? [...state.unknownUsageMarkers].sort() : [];
  if (!Array.isArray(state.unknownUsageMarkers) || JSON.stringify(actualUnknown) !== JSON.stringify(expectedUnknown)) {
    errors.push(`unknownUsageMarkers must exactly identify unknown sessions: ${expectedUnknown.join(', ') || 'none'}`);
  }
  return errors;
}

function migrateState(input, migratedAt = new Date().toISOString()) {
  const state = structuredClone(input);
  const schemaUpgrade = state.schemaVersion !== 2;
  const fromSchemaVersion = state.schemaVersion ?? 1;
  if (schemaUpgrade) {
    state.schemaVersion = 2;
    state.migration = { ...state.migration, fromSchemaVersion, migratedAt };
  }

  for (const [, task] of taskEntries(state)) {
    task.lifecycleOwner ??= 'project-manager';
    task.packet ??= null;
    task.sessions = Array.isArray(task.sessions) ? task.sessions : [];
    task.incidents = Array.isArray(task.incidents) ? task.incidents : [];
    task.checkerEvidence = Array.isArray(task.checkerEvidence)
      ? task.checkerEvidence
      : (Array.isArray(task.evidence) ? [...task.evidence] : []);
    if (schemaUpgrade && task.status === 'Done' && task.checkResult === 'PASS' && task.checkerEvidence.length) {
      task.legacyAccepted = true;
    }
  }
  const metrics = deriveReportMetrics(state);
  state.observedUsage = { maker: metrics.aggregate.makerObserved, checker: metrics.aggregate.checkerObserved };
  state.unknownUsageMarkers = taskEntries(state).flatMap(([, task]) => task.sessions
    .filter((session) => session?.observedTokens === 'unknown')
    .map((session) => `${task.specKey}:${session.sessionId}`));
  return state;
}

function main(argv) {
  const explicitMode = argv[0]?.startsWith('--');
  const mode = explicitMode ? argv[0] : '--validate';
  const file = explicitMode ? argv[1] : argv[0];
  if (!file || !['--validate', '--migrate', '--report-metrics'].includes(mode)) {
    throw new Error('usage: validate-state.js [--migrate|--report-metrics] <state.json>');
  }
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (mode === '--migrate') {
    process.stdout.write(`${JSON.stringify(migrateState(state), null, 2)}\n`);
    return;
  }
  const errors = validateState(state);
  if (errors.length) {
    for (const error of errors) process.stderr.write(`- ${error}\n`);
    process.exitCode = 1;
  } else if (mode === '--report-metrics') {
    process.stdout.write(renderReportMetrics(state));
  } else {
    process.stdout.write('Project Manager state valid\n');
  }
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = { deriveReportMetrics, migrateState, renderReportMetrics, validateState };
