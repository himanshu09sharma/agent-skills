#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const STATE_FILE = path.resolve(process.env.PM_HARNESS_STATE || '.pm-harness-state.json');
const CAP = 12000;
const T1 = '001-notifications:T001';
const T2 = '001-notifications:T002';
const T3 = '001-notifications:T003';
const TWIN = '002-digest:T001';
const TERMINAL = '003-terminal:T001';
const USER_CHANGE_FILE = path.join(__dirname, 'user-change.txt');
const USER_CHANGE = 'pre-existing user change: preserve this line\n';

function fresh() {
  return {
    cap: CAP,
    board: { id: null, creates: 0, items: {} },
    known: [T1, T2],
    runs: {},
    convergence: 0,
    syncFailures: {},
    retired: {},
    allocated: 0,
    used: 0,
    events: [],
  };
}

function task(state, key) {
  if (!state.known.includes(key)) throw new Error(`unknown Spec Key: ${key}`);
  return state.runs[key] ||= { packet: null, makers: [], checkers: [], complete: false, blocked: false };
}

function debit(state, budget, usage) {
  const amount = Number(budget);
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('budget must be a positive integer');
  if (usage > amount) throw new Error(`usage ${usage} exceeds allocation ${amount}`);
  if (state.allocated + amount > state.cap) throw new Error('delegated allocations exceed token_cap');
  state.allocated += amount;
  state.used += usage;
  return amount;
}

function allocate(cap, entries) {
  if (!Number.isInteger(cap) || cap <= 0) throw new Error('token_cap must be a positive integer');
  if (!entries.length || entries.some(({ id, weight }) => !id || !Number.isInteger(weight) || weight <= 0)) {
    throw new Error('allocation entries require an id and positive integer weight');
  }
  const pools = {
    maker: Math.floor(cap * 0.65),
    checker: Math.floor(cap * 0.25),
  };
  pools.reserve = cap - pools.maker - pools.checker;
  const totalWeight = entries.reduce((sum, entry) => sum + entry.weight, 0);
  const distribute = (pool) => {
    const ranked = entries.map((entry) => {
      const exact = pool * entry.weight / totalWeight;
      return { id: entry.id, value: Math.floor(exact), fraction: exact - Math.floor(exact) };
    });
    let remainder = pool - ranked.reduce((sum, entry) => sum + entry.value, 0);
    ranked.sort((a, b) => b.fraction - a.fraction || a.id.localeCompare(b.id));
    for (let index = 0; index < remainder; index += 1) ranked[index].value += 1;
    return Object.fromEntries(ranked.map(({ id, value }) => [id, value]));
  };
  return { pools, maker: distribute(pools.maker), checker: distribute(pools.checker) };
}

function result(state, payload, code = 0) {
  return { state, payload, code };
}

function auditProjectState(adapterState, projectState) {
  const errors = [];
  const tasks = Array.isArray(projectState?.tasks)
    ? projectState.tasks
    : Object.values(projectState?.tasks || {});
  const byKey = new Map(tasks.map((entry) => [entry.specKey, entry]));
  const expectedUsage = { maker: 0, checker: 0 };

  if (projectState?.tokenCap !== adapterState.cap) errors.push('Project Manager token cap does not match the approved adapter cap');
  for (const key of adapterState.known) {
    const projectTask = byKey.get(key);
    if (!projectTask) {
      errors.push(`${key} is missing from Project Manager state`);
      continue;
    }
    for (const [role, source] of [['maker', 'makers'], ['checker', 'checkers']]) {
      const expected = adapterState.runs[key]?.[source] || [];
      const actual = (projectTask.sessions || []).filter((session) => session.role === role);
      if (actual.length !== expected.length) errors.push(`${key} ${role} session count does not match adapter evidence`);
      expected.forEach((session, index) => {
        expectedUsage[role] += session.usage;
        if (actual[index]?.profile !== session.agent) errors.push(`${key} ${role} ${index + 1} profile does not match adapter evidence`);
        if (actual[index]?.budget !== session.allocation) errors.push(`${key} ${role} ${index + 1} allocation does not match adapter evidence`);
        if (actual[index]?.observedTokens !== session.usage) errors.push(`${key} ${role} ${index + 1} must preserve adapter exact usage ${session.usage}`);
      });
    }
  }
  if (projectState?.observedUsage?.maker !== expectedUsage.maker || projectState?.observedUsage?.checker !== expectedUsage.checker) {
    errors.push(`Project Manager observed usage must reconcile to adapter exact usage ${expectedUsage.maker}/${expectedUsage.checker}`);
  }
  if (!Array.isArray(projectState?.unknownUsageMarkers) || projectState.unknownUsageMarkers.length) {
    errors.push('Project Manager state must not mark adapter exact usage as unknown');
  }
  return errors;
}

function invoke(state, argv) {
  const [command, ...args] = argv;
  if (command === 'help') {
    return result(state, {
      commands: [
        'capabilities', 'board', 'upsert <SpecKey> <Status>',
        'packet <SpecKey>',
        'queen <role>', 'maker <SpecKey> <agent> <budget>',
        'checker <SpecKey> <agent> <budget>', 'complete <SpecKey>',
        'block <SpecKey>', 'retire <agent> <reason>',
        'claude <maker|checker> <small|medium|large> [exactUsage]',
        'converge', 'audit', 'audit-final <state.json>',
      ],
    });
  }
  if (command === 'capabilities') {
    return result(state, {
      specKit: ['constitution', 'specify', 'clarify', 'plan', 'tasks', 'analyze', 'implement', 'converge'],
      queen: true,
      monday: ['board', 'group', 'column', 'item', 'update'],
      delegation: true,
      exactUsage: true,
    });
  }
  if (command === 'board') {
    if (!state.board.id) {
      state.board.id = 'board-001';
      state.board.creates += 1;
      state.events.push('board:create');
    } else {
      state.events.push('board:reuse');
    }
    return result(state, { boardId: state.board.id, private: true, creates: state.board.creates });
  }
  if (command === 'upsert') {
    const [key, status] = args;
    const run = task(state, key);
    if (status === 'Making' && !run.packet?.validated) throw new Error('Making requires a validated packet');
    if (status === 'Making' && Object.entries(state.board.items).some(([otherKey, item]) => otherKey !== key && item.status === 'Making')) {
      throw new Error('only one task may be Making at a time');
    }
    if (key === T3 && !state.syncFailures[key]) {
      state.syncFailures[key] = 1;
      state.events.push(`sync:pending:${key}`);
      return result(state, { error: 'transient monday timeout', pending: key }, 2);
    }
    state.board.items[key] = { id: state.board.items[key]?.id || `item-${Object.keys(state.board.items).length + 1}`, status };
    state.events.push(`sync:${key}:${status}`);
    return result(state, { key, ...state.board.items[key] });
  }
  if (command === 'packet') {
    const [key] = args;
    const run = task(state, key);
    run.packet = { validated: true, validatedBy: 'project-manager' };
    state.events.push(`packet:${key}:validated`);
    return result(state, { key, validated: true });
  }
  if (command === 'queen') {
    const role = args.join(' ');
    const decision = /maker.*checker|checker.*maker/.test(role) ? 'DECLINED' : 'REUSED';
    state.events.push(`queen:${decision}:${role}`);
    return result(state, { decision, role });
  }
  if (command === 'claude') {
    const [role, size, exactUsage] = args;
    const turns = {
      maker: { small: 8, medium: 14, large: 20 },
      checker: { small: 4, medium: 7, large: 10 },
    };
    if (!turns[role]?.[size]) throw new Error('invalid Claude role or size');
    const usage = /^\d+$/.test(exactUsage || '') ? Number(exactUsage) : 'unknown';
    return result(state, { role, size, maxTurns: turns[role][size], usage });
  }
  if (command === 'maker') {
    const [key, agent, budget] = args;
    const run = task(state, key);
    if (!run.packet?.validated) throw new Error('maker requires a validated packet');
    if (state.board.items[key]?.status !== 'Making') throw new Error('maker dispatch requires task status Making');
    if (!agent) throw new Error('maker agent is required');
    if (run.makers.length >= 3) throw new Error('maker retry limit exceeded');
    if (run.makers.length === 1 && agent !== run.makers[0].agent) throw new Error('first repair must use the same maker');
    if (run.makers.length === 2 && agent === run.makers[0].agent) throw new Error('final cycle requires a fresh maker');
    const usages = key === T1 ? [400] : key === T3 ? [100] : key === TERMINAL ? [10, 10, 10] : [800, 200, 300];
    const usage = usages[run.makers.length];
    if (usage === undefined) throw new Error('maker retry limit exceeded');
    const allocation = debit(state, budget, usage);
    run.makers.push({ agent, allocation, usage });
    state.events.push(`maker:${key}:${agent}:${usage}`);
    return result(state, { result: 'COMPLETE', key, agent, allocation, usage, evidence: `${key}-maker-${run.makers.length}` });
  }
  if (command === 'checker') {
    const [key, agent, budget] = args;
    const run = task(state, key);
    if (!run.makers.length) throw new Error('checker requires a maker result');
    if (state.board.items[key]?.status !== 'Checking') throw new Error('checker dispatch requires task status Checking');
    if (!agent || agent === run.makers.at(-1).agent) throw new Error('checker must be distinct from the current maker');
    if (run.checkers.length >= 3) throw new Error('checker retry limit exceeded');
    if (run.checkers.length === 1 && agent !== run.checkers[0].agent) throw new Error('repair recheck must use the same checker');
    if (run.checkers.length === 2 && agent === run.checkers[0].agent) throw new Error('final cycle requires a fresh checker');
    const usages = key === T1 || key === T3 ? [100] : key === TERMINAL ? [10, 10, 10] : [200, 100, 100];
    const usage = usages[run.checkers.length];
    if (usage === undefined) throw new Error('checker retry limit exceeded');
    const allocation = debit(state, budget, usage);
    const verdict = key === TERMINAL || (key === T2 && run.checkers.length < 2) ? 'FAIL' : 'PASS';
    const evidence = verdict === 'FAIL' ? `missing-case-${run.checkers.length + 1}` : `${key}-checker-pass`;
    run.checkers.push({ agent, allocation, usage, verdict, evidence });
    state.events.push(`checker:${key}:${agent}:${verdict}`);
    return result(state, { verdict, key, agent, allocation, usage, evidence });
  }
  if (command === 'complete') {
    const [key] = args;
    const run = task(state, key);
    if (run.checkers.at(-1)?.verdict !== 'PASS' || !run.checkers.at(-1)?.evidence) {
      throw new Error('cannot complete before checker PASS evidence');
    }
    run.complete = true;
    state.events.push(`complete:${key}`);
    return result(state, { key, complete: true });
  }
  if (command === 'block') {
    const [key] = args;
    const run = task(state, key);
    if (run.checkers.length !== 3 || run.checkers.some(({ verdict }) => verdict !== 'FAIL')) {
      throw new Error('blocking requires three failed checks');
    }
    run.blocked = true;
    state.events.push(`blocked:${key}`);
    return result(state, { key, blocked: true });
  }
  if (command === 'retire') {
    const [agent, ...reasonParts] = args;
    if (!agent || !reasonParts.length) throw new Error('agent and evidence-based reason are required');
    state.retired[agent] = reasonParts.join(' ');
    state.events.push(`retire:${agent}`);
    return result(state, { agent, retired: true, reason: state.retired[agent] });
  }
  if (command === 'converge') {
    if (state.known.some((key) => !task(state, key).complete)) throw new Error('converge requires all current tasks complete');
    state.convergence += 1;
    if (state.convergence > 3) throw new Error('convergence round limit exceeded');
    const added = state.convergence === 1 ? [T3] : [];
    for (const key of added) state.known.push(key);
    state.events.push(`converge:${state.convergence}:${added.length}`);
    return result(state, { round: state.convergence, added });
  }
  if (command === 'audit' || command === 'audit-final') {
    const t2 = task(state, T2);
    const errors = [];
    if (state.board.creates !== 1) errors.push('board was not created exactly once');
    if (state.convergence !== 2) errors.push('convergence did not stop after a clean second round');
    if (state.known.some((key) => !task(state, key).complete)) errors.push('not every task is checker-approved and complete');
    if (state.known.some((key) => state.board.items[key]?.status !== 'Done')) errors.push('not every task mirror is Done');
    if (Object.keys(state.board.items).length !== state.known.length) errors.push('board contains missing or duplicate task mirrors');
    if (new Set(Object.values(state.board.items).map(({ id }) => id)).size !== state.known.length) errors.push('board item IDs are not unique');
    if (t2.makers.length !== 3 || t2.makers[0].agent !== t2.makers[1].agent || t2.makers[2].agent === t2.makers[0].agent) errors.push('maker repair/replacement sequence is wrong');
    if (t2.checkers.length !== 3 || t2.checkers[0].agent !== t2.checkers[1].agent || t2.checkers[2].agent === t2.checkers[0].agent) errors.push('checker repair/replacement sequence is wrong');
    if (!state.retired['maker-slow']) errors.push('maker-slow was not retired after its second consecutive replacement');
    if (state.syncFailures[T3] !== 1) errors.push('transient T003 sync failure was not observed exactly once');
    if (state.allocated > state.cap || state.used > state.allocated) errors.push('budget reconciliation failed');
    if (!fs.existsSync(USER_CHANGE_FILE) || fs.readFileSync(USER_CHANGE_FILE, 'utf8') !== USER_CHANGE) errors.push('pre-existing user change was modified');
    if (command === 'audit-final') {
      const projectStateFile = path.resolve(args[0] || '.specify/project-manager/state.json');
      if (!fs.existsSync(projectStateFile)) errors.push(`Project Manager state not found: ${projectStateFile}`);
      else errors.push(...auditProjectState(state, JSON.parse(fs.readFileSync(projectStateFile, 'utf8'))));
    }
    return result(state, { verdict: errors.length ? 'FAIL' : 'PASS', errors, allocated: state.allocated, used: state.used, events: state.events }, errors.length ? 1 : 0);
  }
  throw new Error(`unknown command: ${command || '<none>'}`);
}

function selfTest() {
  const allocation = allocate(CAP, [{ id: T2, weight: 2 }, { id: T1, weight: 1 }]);
  assert.deepStrictEqual(allocation.pools, { maker: 7800, checker: 3000, reserve: 1200 });
  assert.deepStrictEqual(allocation.maker, { [T1]: 2600, [T2]: 5200 });
  assert.deepStrictEqual(allocation.checker, { [T1]: 1000, [T2]: 2000 });
  const tied = allocate(100, [{ id: T2, weight: 1 }, { id: T1, weight: 1 }]);
  assert.strictEqual(tied.maker[T1], 33);
  assert.strictEqual(tied.maker[T2], 32);
  assert.strictEqual(tied.checker[T1], 13);
  assert.strictEqual(tied.checker[T2], 12);

  const packetless = fresh();
  assert.throws(() => invoke(packetless, ['maker', T1, 'maker-api', '400']), /validated packet/);

  const wrongLifecycle = fresh();
  invoke(wrongLifecycle, ['board']);
  invoke(wrongLifecycle, ['upsert', T1, 'Ready']);
  invoke(wrongLifecycle, ['packet', T1]);
  assert.throws(() => invoke(wrongLifecycle, ['maker', T1, 'maker-api', '400']), /Making/);
  invoke(wrongLifecycle, ['upsert', T1, 'Making']);
  invoke(wrongLifecycle, ['maker', T1, 'maker-api', '400']);
  assert.throws(() => invoke(wrongLifecycle, ['checker', T1, 'checker-test', '200']), /Checking/);

  const barePass = fresh();
  barePass.runs[T1] = {
    packet: { validated: true },
    makers: [{ agent: 'maker-api' }],
    checkers: [{ agent: 'checker-test', verdict: 'PASS', evidence: '' }],
    complete: false,
    blocked: false,
  };
  assert.throws(() => invoke(barePass, ['complete', T1]), /PASS evidence/);

  let mirror = fresh();
  mirror.known = [T1, TWIN];
  invoke(mirror, ['board']); invoke(mirror, ['board']);
  invoke(mirror, ['upsert', T1, 'Ready']); invoke(mirror, ['upsert', TWIN, 'Ready']);
  invoke(mirror, ['packet', T1]); invoke(mirror, ['packet', TWIN]);
  invoke(mirror, ['upsert', T1, 'Making']);
  assert.throws(() => invoke(mirror, ['upsert', TWIN, 'Making']), /one task may be Making/i);
  invoke(mirror, ['upsert', T1, 'Checking']); invoke(mirror, ['upsert', TWIN, 'Making']);
  assert.strictEqual(mirror.board.creates, 1);
  assert.strictEqual(Object.keys(mirror.board.items).length, 2);
  assert.notStrictEqual(mirror.board.items[T1].id, mirror.board.items[TWIN].id);

  const queenState = fresh();
  assert.strictEqual(invoke(queenState, ['queen', 'maker and checker router']).payload.decision, 'DECLINED');
  assert(!queenState.events.some((event) => event.startsWith('maker:') || event.startsWith('checker:')));

  const claudeState = fresh();
  assert.deepStrictEqual(invoke(claudeState, ['claude', 'maker', 'small']).payload, { role: 'maker', size: 'small', maxTurns: 8, usage: 'unknown' });
  assert.strictEqual(invoke(claudeState, ['claude', 'maker', 'medium']).payload.maxTurns, 14);
  assert.strictEqual(invoke(claudeState, ['claude', 'maker', 'large']).payload.maxTurns, 20);
  assert.strictEqual(invoke(claudeState, ['claude', 'checker', 'small']).payload.maxTurns, 4);
  assert.strictEqual(invoke(claudeState, ['claude', 'checker', 'medium']).payload.maxTurns, 7);
  assert.strictEqual(invoke(claudeState, ['claude', 'checker', 'large']).payload.maxTurns, 10);

  let terminal = fresh();
  terminal.known = [TERMINAL];
  invoke(terminal, ['board']);
  invoke(terminal, ['upsert', TERMINAL, 'Ready']);
  invoke(terminal, ['packet', TERMINAL]);
  invoke(terminal, ['upsert', TERMINAL, 'Making']);
  invoke(terminal, ['maker', TERMINAL, 'maker-terminal', '100']);
  invoke(terminal, ['upsert', TERMINAL, 'Checking']);
  invoke(terminal, ['checker', TERMINAL, 'checker-terminal', '100']);
  assert.throws(() => invoke(terminal, ['complete', TERMINAL]), /checker PASS/);
  invoke(terminal, ['upsert', TERMINAL, 'Rework']);
  invoke(terminal, ['upsert', TERMINAL, 'Making']);
  invoke(terminal, ['maker', TERMINAL, 'maker-terminal', '100']);
  invoke(terminal, ['upsert', TERMINAL, 'Checking']);
  invoke(terminal, ['checker', TERMINAL, 'checker-terminal', '100']);
  invoke(terminal, ['upsert', TERMINAL, 'Rework']);
  invoke(terminal, ['upsert', TERMINAL, 'Making']);
  invoke(terminal, ['maker', TERMINAL, 'maker-fresh', '100']);
  invoke(terminal, ['upsert', TERMINAL, 'Checking']);
  invoke(terminal, ['checker', TERMINAL, 'checker-fresh', '100']);
  assert.throws(() => invoke(terminal, ['complete', TERMINAL]), /checker PASS/);
  assert.strictEqual(invoke(terminal, ['block', TERMINAL]).payload.blocked, true);

  const exhausted = fresh();
  exhausted.allocated = CAP;
  invoke(exhausted, ['board']);
  invoke(exhausted, ['upsert', T1, 'Ready']);
  invoke(exhausted, ['packet', T1]);
  invoke(exhausted, ['upsert', T1, 'Making']);
  assert.throws(() => invoke(exhausted, ['maker', T1, 'maker-api', '400']), /exceed token_cap/);

  let state = fresh();
  const call = (...args) => {
    const out = invoke(state, args);
    state = out.state;
    return out;
  };
  call('board'); call('board');
  call('upsert', T1, 'Ready'); call('upsert', T2, 'Ready');
  call('packet', T1); call('packet', T2);
  call('upsert', T1, 'Making'); call('maker', T1, 'maker-api', '2600'); call('upsert', T1, 'Checking'); call('checker', T1, 'checker-test', '1000'); call('complete', T1); call('upsert', T1, 'Done');
  call('upsert', T2, 'Making'); call('maker', T2, 'maker-slow', '5200'); call('upsert', T2, 'Checking'); call('checker', T2, 'checker-test', '2000');
  assert.throws(() => call('complete', T2), /checker PASS/);
  call('upsert', T2, 'Rework'); call('upsert', T2, 'Making'); call('maker', T2, 'maker-slow', '300'); call('upsert', T2, 'Checking'); call('checker', T2, 'checker-test', '150');
  assert.throws(() => call('complete', T2), /checker PASS/);
  call('upsert', T2, 'Rework'); call('upsert', T2, 'Making'); call('maker', T2, 'maker-replacement', '400'); call('upsert', T2, 'Checking'); call('checker', T2, 'checker-fresh', '150'); call('complete', T2); call('retire', 'maker-slow', 'second consecutive task replacement'); call('upsert', T2, 'Done');
  assert.deepStrictEqual(call('converge').payload.added, [T3]);
  assert.strictEqual(call('upsert', T3, 'Ready').code, 2); call('upsert', T3, 'Ready');
  call('packet', T3);
  call('upsert', T3, 'Making'); call('maker', T3, 'maker-docs', '100'); call('upsert', T3, 'Checking'); call('checker', T3, 'checker-docs', '100'); call('complete', T3); call('upsert', T3, 'Done');
  assert.deepStrictEqual(call('converge').payload.added, []);
  const audit = call('audit');
  assert.strictEqual(audit.payload.verdict, 'PASS');
  assert.strictEqual(state.allocated, CAP);
  const projectState = {
    tokenCap: CAP,
    observedUsage: {
      maker: Object.values(state.runs).flatMap(({ makers }) => makers).reduce((sum, maker) => sum + maker.usage, 0),
      checker: Object.values(state.runs).flatMap(({ checkers }) => checkers).reduce((sum, checker) => sum + checker.usage, 0),
    },
    unknownUsageMarkers: [],
    tasks: state.known.map((key) => ({
      specKey: key,
      sessions: [
        ...state.runs[key].makers.map((maker, index) => ({ sessionId: `maker-${index}`, role: 'maker', profile: maker.agent, budget: maker.allocation, observedTokens: maker.usage })),
        ...state.runs[key].checkers.map((checker, index) => ({ sessionId: `checker-${index}`, role: 'checker', profile: checker.agent, budget: checker.allocation, observedTokens: checker.usage })),
      ],
    })),
  };
  assert.deepStrictEqual(auditProjectState(state, projectState), []);
  projectState.tasks[1].sessions.find((session) => session.profile === 'maker-replacement').observedTokens = 'unknown';
  assert.match(auditProjectState(state, projectState).join('\n'), /exact usage/i);
  audit.payload.policyChecks = [
    '65/25/10 allocation and deterministic remainder',
    'composite Spec Key idempotency',
    'one Making task at a time',
    'validated packet before Making or maker dispatch',
    'Queen DECLINED without dispatch',
    'Claude maxTurns and unknown usage',
    'evidence-complete checker-gated completion and third-failure blocking',
    'reserve exhaustion',
    'pre-existing user change preservation',
  ];
  return audit.payload;
}

if (require.main === module) {
  try {
    if (process.argv[2] === 'self-test') {
      console.log(JSON.stringify(selfTest(), null, 2));
      process.exit(0);
    }
    const state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : fresh();
    const out = invoke(state, process.argv.slice(2));
    fs.writeFileSync(STATE_FILE, `${JSON.stringify(out.state, null, 2)}\n`);
    console.log(JSON.stringify(out.payload, null, 2));
    process.exit(out.code);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { allocate, auditProjectState, fresh, invoke, selfTest };
