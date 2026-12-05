const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const S = require('../renderer/sync-core');
const account = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const device = () => crypto.randomUUID();
const copy = value => JSON.parse(JSON.stringify(value));
const data = (todos = [], extras = {}) => ({ events: [], todos, projects: [], categories: [], goalRecords: [], goalDays: [], settings: { theme: 'dark', autoStart: true, notifications: false, dataDir: 'device-only' }, ...extras });
const todo = (title, id = 'task-1') => ({ id, title, done: false });
let passed = 0;
function test(name, fn) { fn(); console.log('PASS', name); passed++; }
class Server {
  constructor() { this.accounts = new Map(); }
  profile(user) {
    if (!this.accounts.has(user)) this.accounts.set(user, { revision: 0, rows: new Map(), receipts: new Map(), conflicts: [] });
    return this.accounts.get(user);
  }
  sync(user, request) {
    const p = this.profile(user), acks = [];
    for (const op of request.ops) {
      const fingerprint = JSON.stringify({ deviceId: request.deviceId, ...op });
      if (p.receipts.has(op.opId)) {
        const previous = p.receipts.get(op.opId); assert.equal(previous.fingerprint, fingerprint); acks.push(previous.ack); continue;
      }
      const key = JSON.stringify([op.kind, op.id]), previous = p.rows.get(key);
      let conflictId = null;
      if ((previous?.revision || 0) !== op.baseRevision && JSON.stringify(previous?.data ?? null) !== JSON.stringify(op.data)) {
        conflictId = crypto.randomUUID(); p.conflicts.push({ conflictId, current: previous?.data ?? null, incoming: op.data });
      }
      p.rows.set(key, { kind: op.kind, id: op.id, revision: ++p.revision, data: copy(op.data) });
      const ack = { opId: op.opId, kind: op.kind, id: op.id, revision: p.revision, conflictId };
      p.receipts.set(op.opId, { fingerprint, ack }); acks.push(ack);
    }
    const remaining = [...p.rows.values()].filter(row => row.revision > request.cursor).sort((a, b) => a.revision - b.revision);
    const changes = remaining.slice(0, request.limit);
    return copy({ acks, changes, cursor: changes.at(-1)?.revision || request.cursor, hasMore: remaining.length > changes.length });
  }
}
const fresh = (value = data(), user = account) => S.createState({ accountId: user, deviceId: device(), data: value });
function exchange(server, state, limit = 100) {
  const prepared = S.prepare(state, { limit });
  return S.accept(prepared.state, server.sync(state.accountId, prepared.request));
}
const visible = state => S.materialize(state, data());

test('Offline journal stages existing data without syncing device settings or requiring a server', () => {
  const input = data([todo('Local only')]);
  const original = copy(input), state = fresh(input);
  assert.equal(S.pendingCount(state), 1);
  assert.deepEqual(input, original);
  assert(!JSON.stringify(state).includes('device-only'));
  assert(!JSON.stringify(state).includes('autoStart'));
  assert.deepEqual(S.materialize(state, input), input);
});
test('Offline edits coalesce, and reverting an unsent addition removes its operation', () => {
  let state = fresh();
  state = S.stage(state, data([todo('A')]));
  state = S.stage(state, data([todo('B')]));
  assert.equal(S.pendingCount(state), 1);
  assert.equal(visible(state).todos[0].title, 'B');
  state = S.stage(state, data()); assert.equal(S.pendingCount(state), 0);
});
test('A durable request retries the same operation after a lost acknowledgement and app restart', () => {
  const server = new Server();
  let state = fresh(data([todo('A')]));
  const prepared = S.prepare(state); state = prepared.state;
  server.sync(account, prepared.request); // Connection lost after the server commits.
  state = S.stage(state, data([todo('B')]));
  state = S.validateState(copy(state), { accountId: account, deviceId: state.deviceId });
  const retry = S.prepare(state);
  assert.deepEqual(retry.request, prepared.request);
  state = S.accept(retry.state, server.sync(account, retry.request));
  assert.equal(server.profile(account).revision, 1);
  assert.equal(visible(state).todos[0].title, 'B');
  assert.equal(S.pendingCount(state), 1);
  state = exchange(server, state);
  assert.equal(S.pendingCount(state), 0);
  assert.equal(server.profile(account).revision, 2);
  assert.equal(server.profile(account).conflicts.length, 0);
});
test('Two offline devices retain both conflicting edits and converge without whole-file overwrite', () => {
  const server = new Server();
  let a = exchange(server, fresh(data([todo('Original')]))), b = exchange(server, fresh());
  a = S.stage(a, data([todo('Changed by A'), todo('Independent A', 'task-a')]));
  b = S.stage(b, data([todo('Changed by B'), todo('Independent B', 'task-b')]));
  a = exchange(server, a); b = exchange(server, b); a = exchange(server, a);
  assert.deepEqual(visible(a).todos.sort((x, y) => x.id.localeCompare(y.id)), visible(b).todos.sort((x, y) => x.id.localeCompare(y.id)));
  assert.equal(visible(a).todos.length, 3);
  assert.equal(server.profile(account).conflicts.length, 1);
  assert.equal(server.profile(account).conflicts[0].current.title, 'Changed by A');
  assert.equal(server.profile(account).conflicts[0].incoming.title, 'Changed by B');
  assert.equal(b.conflictIds.length, 1);
});
test('Concurrent deletion and edit preserve the tombstone in the conflict record', () => {
  const server = new Server();
  let a = exchange(server, fresh(data([todo('Original')]))), b = exchange(server, fresh());
  a = S.stage(a, data()); b = S.stage(b, data([todo('Edited offline')]));
  a = exchange(server, a); b = exchange(server, b); a = exchange(server, a);
  assert.equal(visible(a).todos[0].title, 'Edited offline');
  assert.equal(server.profile(account).conflicts[0].current, null);
});
test('An unsent edit is not silently rebased over a newer remote value during a pull', () => {
  const server = new Server();
  let a = exchange(server, fresh(data([todo('Original')]))), b = exchange(server, fresh());
  let flight = S.prepare(b); b = S.stage(flight.state, data([todo('Local draft')]));
  a = exchange(server, S.stage(a, data([todo('Remote edit')])));
  b = S.accept(b, server.sync(account, flight.request));
  assert.equal(visible(b).todos[0].title, 'Local draft');
  b = exchange(server, b);
  assert.equal(server.profile(account).conflicts.length, 1);
});
test('Paged change cursors keep tombstones and never skip writes acknowledged beyond the first page', () => {
  const server = new Server();
  let a = fresh(data(Array.from({ length: 5 }, (_, i) => todo('Task ' + i, 'id-' + i))));
  a = exchange(server, a, 1);
  assert.equal(a.cursor, 1); assert.equal(S.pendingCount(a), 0);
  for (let i = 0; i < 4; i++) a = exchange(server, a, 1);
  assert.equal(a.cursor, 5); assert.equal(visible(a).todos.length, 5);
  a = exchange(server, S.stage(a, data()), 1);
  let b = fresh();
  for (let i = 0; i < 5; i++) b = exchange(server, b, 1);
  assert.equal(b.cursor, 10); assert.deepEqual(visible(b).todos, []);
});
test('Practice, missed days and orphaned child records survive without cascading data loss', () => {
  const fixture = data([], {
    projects: [],
    goalRecords: [{ id: 'practice-1', activityId: 'deleted-parent', date: '2026-11-13' }],
    goalDays: [{ goalId: 'deleted-parent', date: '2026-11-13', status: 'missed' }]
  });
  const server = new Server(); exchange(server, fresh(fixture));
  const restored = visible(exchange(server, fresh()));
  assert.deepEqual(restored.goalRecords, fixture.goalRecords); assert.deepEqual(restored.goalDays, fixture.goalDays);
});
test('Account switching cannot reuse another account journal or expose its rows', () => {
  const server = new Server(), a = exchange(server, fresh(data([todo('Private')])));
  assert.throws(() => S.validateState(a, { accountId: other }), /another account/);
  assert.throws(() => S.validateState(a, { deviceId: device() }), /another account or device/);
  const b = exchange(server, fresh(data(), other)); assert.deepEqual(visible(b).todos, []);
});
test('Malformed receipts, duplicate acknowledgements and stale cursors leave the input untouched', () => {
  const server = new Server(), prepared = S.prepare(fresh(data([todo('Private')]))), before = copy(prepared.state);
  const response = server.sync(account, prepared.request);
  assert.throws(() => S.accept(prepared.state, { ...response, acks: [] }));
  assert.throws(() => S.accept(prepared.state, { ...response, changes: [{ ...response.changes[0], revision: 0 }] }));
  assert.throws(() => S.accept(prepared.state, { ...response, cursor: response.cursor + 10 }), /cursor/);
  assert.throws(() => S.accept(prepared.state, { ...response, changes: [], cursor: 0, hasMore: true }), /cursor/);
  assert.throws(() => S.accept(prepared.state, { ...response, acks: [{ ...response.acks[0], id: 'wrong' }] }));
  assert.deepEqual(prepared.state, before);
});
// 0.1.7부터: 문제 있는 항목 하나가 동기화 전체를 멈추지 않도록, 그 항목만 이 PC에 보류합니다.
test('Duplicate identifiers and invalid record dates are held on this PC instead of stopping the journal', () => {
  const state = fresh(), before = copy(state);
  const dup = S.stage(state, data([todo('A'), todo('B')]));
  assert.equal(S.pendingCount(dup), 1);
  assert.deepEqual(S.heldItems(dup), [{ kind: 'todos', label: 'B', reason: '같은 ID를 쓰는 항목이 또 있어요.' }]);
  const day = S.stage(state, data([], { goalDays: [{ goalId: 'g', date: '2026-02-30', status: 'missed' }] }));
  assert.equal(S.pendingCount(day), 0);
  assert.deepEqual(S.heldItems(day).map(i => i.reason), ['날짜가 올바르지 않아요.']);
  assert.deepEqual(state, before, 'staging never mutates its input');
});
const backwards = { id: 'e-back', title: 'Backwards meeting', start: '2026-11-13T10:00', end: '2026-11-13T09:00', timeType: 'range', allDay: false };
test('An event ending before it starts is held on this PC while the other items keep syncing', () => {
  const server = new Server(), input = data([todo('Good')], { events: [backwards] });
  let state = fresh(input);
  assert.equal(S.pendingCount(state), 1);
  assert.deepEqual(S.heldItems(state), [{ kind: 'events', label: 'Backwards meeting', reason: '끝나는 시각이 시작보다 빨라요.' }]);
  state = exchange(server, state);
  assert.deepEqual([...server.profile(account).rows.values()].map(r => r.id), ['task-1']);
  assert.deepEqual(S.materialize(state, input), input, 'the held event stays on this PC unchanged');
  const fixed = data([todo('Good')], { events: [{ ...backwards, end: '2026-11-13T11:00' }] });
  state = S.stage(state, fixed);
  assert.deepEqual(S.heldItems(state), []);
  state = exchange(server, state);
  assert.equal(server.profile(account).rows.get(JSON.stringify(['events', 'e-back'])).data.end, '2026-11-13T11:00');
  assert.deepEqual(S.materialize(state, fixed), fixed);
});
test('A synced event edited into an invalid range is neither sent nor deleted from the server', () => {
  const server = new Server(), good = { ...backwards, end: '2026-11-13T11:00' };
  let state = exchange(server, fresh(data([], { events: [good, { ...good, id: 'e-2', title: 'Other' }] })));
  const local = data([], { events: [backwards, { ...good, id: 'e-2', title: 'Other' }] });
  state = S.stage(state, local);
  assert.equal(S.pendingCount(state), 0, 'no delete or edit is queued for the held event');
  state = exchange(server, state);
  assert.equal(server.profile(account).rows.get(JSON.stringify(['events', 'e-back'])).data.end, '2026-11-13T11:00');
  assert.deepEqual(S.materialize(state, local), local, 'order and the local version are kept');
  const restarted = S.validateState(copy(state));
  assert.deepEqual(S.materialize(restarted, local), local);
  assert.equal(S.mergeVisible(local, local, local).events[0].end, '2026-11-13T09:00', 'the screen merge tolerates the held item');
  assert.throws(() => S.validateState({ ...copy(state), invalid: { x: { kind: 'nope', data: {}, reason: '', index: 0 } } }), /Invalid/);
});
test('A large local edit survives a remote change, restart and shortening, preserving the conflict', () => {
  const server = new Server();
  let a = exchange(server, fresh(data([todo('Original')]))), b = exchange(server, fresh());
  const large = { ...todo('Local'), memo: '한'.repeat(70000) };
  a = S.stage(a, data([large, todo('Independent', 'second')]));
  b = exchange(server, S.stage(b, data([todo('Remote')])));
  const prepared = S.prepare(a);
  assert.deepEqual(prepared.request.ops.map(op => op.id), ['second']);
  a = S.accept(prepared.state, server.sync(account, prepared.request));
  a = S.validateState(copy(a));
  assert.deepEqual(visible(a).todos.find(t => t.id === large.id), large);
  assert.deepEqual(S.pendingSummary(a), { total: 1, sendable: 0, oversizedItems: [{ kind: 'todos', label: 'Local' }], quotaHeld: 0 });
  assert.deepEqual(S.prepare(a).request.ops, []);
  assert.equal(S.mergeVisible(data(), visible(a), data()).todos[0].memo, large.memo);
  const shortened = visible(a); shortened.todos.find(t => t.id === large.id).memo = 'short';
  a = exchange(server, S.stage(a, shortened));
  assert.equal(a.conflictIds.length, 1);
  b = exchange(server, b);
  assert.equal(visible(b).todos.find(t => t.id === large.id).memo, 'short');
  assert.equal(S.pendingCount(a), 0);
});
test('A retry persisted by the old compact-size check holds only the unsendable item', () => {
  const state = fresh(data([todo('OK', 'other'), todo('')]));
  const prepared = S.prepare(state).state;
  const op = prepared.inFlight.ops.find(op => op.id === 'task-1');
  op.data.title = 'x'.repeat(200000 - Buffer.byteLength(JSON.stringify(op.data)));
  prepared.local[JSON.stringify(['todos', op.id])].data = copy(op.data);
  assert.equal(Buffer.byteLength(JSON.stringify(op.data)), 200000);
  const retry = S.prepare(prepared);
  assert.deepEqual(retry.request.ops, prepared.inFlight.ops.filter(row => row.id === 'other'));
  assert.equal(S.pendingSummary(retry.state).oversizedItems.length, 1);
});
test('Fresh devices adopt renamed, deleted and never-created factory categories, keeping guest-created categories', () => {
  const server = new Server(), stock = S.defaultCategories();
  const changed = { ...stock[0], name: '동아리' }, custom = { id: 'custom', name: '동호회', color: '#123456' };
  // These rows were written by an older client. Other stock IDs never existed.
  server.sync(account, { deviceId: device(), cursor: 0, limit: 100, ops: [changed, stock[1]].map((cat, i) => ({
    opId: crypto.randomUUID(), kind: 'categories', id: cat.id, baseRevision: 0, data: i ? null : cat,
  })) });
  let state = fresh(data([], { categories: [...stock, custom] }));
  assert.deepEqual(S.prepare(state).request.ops, []);
  for (let i = 0; i < 4; i++) state = exchange(server, state, 1);
  assert.deepEqual(visible(state).categories.map(c => c.name).sort(), [changed.name, custom.name].sort());
  assert.equal(server.profile(account).conflicts.length, 0);
});
test('Concurrent initialization and a lost factory receipt cannot undo edits or resurrect a deletion', () => {
  const server = new Server(), stock = S.defaultCategories();
  let a = exchange(server, fresh(data([], { categories: stock.slice(0, 2) })));
  let b = exchange(server, fresh(data([], { categories: stock })));
  const delayed = S.prepare(b);
  a = exchange(server, a);
  const changed = { ...stock[0], name: '동아리' };
  a = exchange(server, S.stage(a, data([], { categories: [changed] })));
  const afterEdits = server.profile(account).revision;
  server.sync(account, delayed.request);
  b = exchange(server, S.validateState(copy(delayed.state)));
  assert.deepEqual(visible(b).categories, [changed]);
  assert.equal(server.profile(account).conflicts.length, 0);
  assert.equal(server.profile(account).revision, afterEdits);
});
test('An interrupted v0.1.5 import replays the original task receipt and keeps later category edits', () => {
  const server = new Server(), stock = S.defaultCategories()[0];
  let old = fresh(data([todo('First')], { categories: [stock] }));
  delete old.categoryImportChecked; delete old.categoryImport;
  const ops = Object.values(old.pending);
  old.inFlight = { deviceId: old.deviceId, cursor: 0, ops, limit: 100 }; old.pending = {};
  const acknowledged = server.sync(account, old.inFlight);
  const revision = acknowledged.acks.find(ack => ack.id === stock.id).revision;
  const renamed = { ...stock, name: '동아리' };
  server.sync(account, { deviceId: device(), cursor: 0, limit: 100, ops: [
    { opId: device(), kind: 'categories', id: stock.id, baseRevision: revision, data: renamed },
  ] });
  old = S.stage(old, data([todo('Edited offline')], { categories: [stock] }));
  const read = S.prepare(old); assert.deepEqual(read.request.ops, []);
  let state = S.accept(read.state, server.sync(account, read.request));
  assert.deepEqual(S.prepare(state).request.ops, ops.filter(op => op.kind === 'todos'));
  state = exchange(server, S.validateState(copy(state)));
  state = exchange(server, state);
  assert.deepEqual(visible(state).todos, [todo('Edited offline')]);
  assert.deepEqual(visible(state).categories, [renamed]);
  assert.equal(server.profile(account).conflicts.length, 0);
});
test('A partially sent v0.1.5 import reconciles unsent defaults even with a saved cursor', () => {
  const server = new Server(), stock = S.defaultCategories(), first = todo('Already sent');
  const ack = exchange(server, fresh(data([first])));
  const renamed = { ...stock[0], name: '동아리' };
  server.sync(account, { deviceId: device(), cursor: ack.cursor, limit: 100, ops: [
    { opId: device(), kind: 'categories', id: renamed.id, baseRevision: 0, data: renamed },
  ] });
  let state = fresh(data([], { categories: stock }));
  delete state.categoryImport; delete state.categoryImportChecked;
  state.cursor = ack.cursor; state.base = copy(ack.base);
  Object.assign(state.local, ack.local);
  assert.deepEqual(S.prepare(state).request.ops, []);
  state = exchange(server, state);
  assert.deepEqual(visible(state).categories, [renamed]);
  assert.deepEqual(visible(state).todos, [first]);
  assert.equal(S.pendingCount(state), 0);
});
test('Three-way UI merge retains edits and deletions made while a native sync event was in flight', () => {
  const base = data([todo('Base'), todo('Delete locally', 'remove')]);
  const remote = data([todo('Remote'), todo('Remote changed removal', 'remove'), todo('Remote addition', 'new')], { settings: { theme: 'light' } });
  const local = data([{ ...todo('Base'), note: 'Typing now' }]);
  const before = copy({ base, remote, local }), merged = S.mergeVisible(base, remote, local);
  assert.equal(merged.todos.find(t => t.id === 'task-1').title, 'Remote');
  assert.equal(merged.todos.find(t => t.id === 'task-1').note, 'Typing now');
  assert(!merged.todos.some(t => t.id === 'remove')); assert(merged.todos.some(t => t.id === 'new'));
  assert.deepEqual(merged.settings, local.settings);
  assert.deepEqual({ base, remote, local }, before);
});
test('Three-way merge favors the current local field on an overlapping edit and keeps a remote deletion editable', () => {
  const base = data([todo('Base')]), local = data([todo('Local')]);
  assert.equal(S.mergeVisible(base, data([todo('Remote')]), local).todos[0].title, 'Local');
  assert.equal(S.mergeVisible(base, data(), local).todos[0].title, 'Local');
});
test('Malformed remote event, category and scalar title fields are rejected before materialization', () => {
  const prepared = S.prepare(fresh());
  const malformed = [
    { kind: 'events', id: 'bad', data: { id: 'bad', title: 'Broken', start: '2026-02-30T09:00' } },
    { kind: 'events', id: 'bad', data: { id: 'bad', title: 'Backwards', start: '2026-11-13T10:00', end: '2026-11-13T09:00' } },
    { kind: 'events', id: 'bad', data: { id: 'bad', title: 'Not a point', start: '2026-11-13T10:00', end: '2026-11-13T11:00', timeType: 'point' } },
    { kind: 'categories', id: 'bad', data: { id: 'bad', color: '#abcdef' } },
    { kind: 'todos', id: 'bad', data: { id: 'bad', title: 42 } }
  ];
  for (const row of malformed) assert.throws(() => S.accept(prepared.state, { acks: [], changes: [{ ...row, revision: 1 }], cursor: 1, hasMore: false }));
  assert.deepEqual(S.materialize(prepared.state).events, []);
});
test('Large offline imports are split into immutable requests below the transport byte limit', () => {
  const rows = Array.from({ length: 25 }, (_, i) => todo('한'.repeat(50000), 'large-' + i));
  const prepared = S.prepare(fresh(data(rows)));
  assert(prepared.request.ops.length > 0 && prepared.request.ops.length < rows.length);
  assert(Buffer.byteLength(JSON.stringify(prepared.request)) < 3 * 1024 * 1024);
  assert.equal(S.pendingCount(prepared.state), rows.length);
  assert.deepEqual(S.prepare(copy(prepared.state)).request, prepared.request);
});
// PostgreSQL의 text/jsonb는 U+0000을 저장하지 못해 요청 전체를 거부합니다.
class PostgresLikeServer extends Server {
  sync(user, request) {
    if (JSON.stringify(request).includes('\\u0000')) throw new Error('unsupported Unicode escape sequence');
    return super.sync(user, request);
  }
}
const nulEvent = { id: 'e-nul', title: 'Imported\u0000 event', memo: 'line\u0000two', start: '2026-11-04T10:00', end: '2026-11-04T11:00', 'x\u0000key': 'kept' };
test('Imported NUL characters are removed so the other records keep syncing', () => {
  const server = new PostgresLikeServer();
  const input = data([todo('Bad\u0000title', 'task-bad'), todo('Good', 'task-good')], { events: [nulEvent] });
  let state = fresh(input);
  state = exchange(server, state);
  assert.equal(S.pendingCount(state), 0);
  const rows = [...server.profile(account).rows.values()].map(row => row.data);
  assert.deepEqual(rows.map(row => row.title).sort(), ['Badtitle', 'Good', 'Imported event']);
  assert.equal(rows.find(row => row.id === 'e-nul').memo, 'linetwo');
  assert.equal(rows.find(row => row.id === 'e-nul').xkey, 'kept');
  // 같은 원본(NUL 포함)을 다시 저장해도 다시 보낼 변경이 생기지 않습니다.
  assert.equal(S.pendingCount(S.stage(state, input)), 0);
});
test('A request saved with NUL characters by an older version is cleaned before its retry', () => {
  const server = new PostgresLikeServer();
  const prepared = S.prepare(fresh(data([todo('Old')])));
  const stuck = copy(prepared.state);
  stuck.inFlight.ops[0].data.title = 'Old\u0000 title';                 // 이전 버전이 저장해 둔 막힌 요청
  // 서버에 한 번도 도달하지 못한, 식별자에 NUL이 든 삭제 요청
  stuck.pending[JSON.stringify(['todos', 'task\u0000nul'])] = { opId: crypto.randomUUID(), kind: 'todos', id: 'task\u0000nul', baseRevision: 0, data: null };
  const retry = S.prepare(stuck);
  assert.equal(retry.request.ops[0].opId, prepared.request.ops[0].opId, 'same receipt');
  assert(!JSON.stringify(retry.request).includes('\\u0000'));
  const state = S.accept(retry.state, server.sync(account, retry.request));
  assert.equal(S.pendingCount(state), 0);
  assert.equal(visible(state).todos[0].title, 'Old title');
});
// 서버 저장 공간 제한(005): 한도를 넘기게 만드는 변경만 항목 단위로 거절됩니다.
class QuotaServer extends Server {
  constructor(maxItems) { super(); this.maxItems = maxItems; }
  sync(user, request) {
    const p = this.profile(user), live = () => [...p.rows.values()].filter(row => row.data !== null).length;
    const allowed = [], rejected = new Set();
    for (const op of request.ops) {
      const key = JSON.stringify([op.kind, op.id]), grows = op.data !== null && !(p.rows.get(key)?.data);
      if (!p.receipts.has(op.opId) && grows && live() + allowed.filter(o => o.data !== null && !p.rows.get(JSON.stringify([o.kind, o.id]))?.data).length >= this.maxItems) rejected.add(op.opId);
      else allowed.push(op);
    }
    const response = super.sync(user, { ...request, ops: allowed });
    const acks = request.ops.map(op => rejected.has(op.opId)
      ? { opId: op.opId, kind: op.kind, id: op.id, revision: null, conflictId: null, rejected: 'quota' }
      : response.acks.find(ack => ack.opId === op.opId));
    const usage = { items: live(), bytes: 0, rows: p.rows.size, maxItems: this.maxItems, maxBytes: 1e9, maxRows: 1e9 };
    return { ...response, acks, usage };
  }
}
test('A quota-rejected item is held locally while other items and pulls keep syncing', () => {
  const server = new QuotaServer(2);
  let state = fresh(data([todo('One', 't1'), todo('Two', 't2'), todo('Three', 't3')]));
  state = exchange(server, state);
  assert.deepEqual(S.pendingSummary(state), { total: 1, sendable: 0, oversizedItems: [], quotaHeld: 1 });
  assert.equal(visible(state).todos.length, 3, 'the held item stays on this PC');
  // 받기와 다른 변경은 계속됩니다. 보류한 항목은 공간이 없으니 다시 보내지 않습니다.
  state = S.stage(state, data([todo('One edited', 't1'), todo('Two', 't2'), todo('Three', 't3')]));
  const next = S.prepare(state);
  assert.deepEqual(next.request.ops.map(op => op.id), ['t1']);
  state = S.accept(next.state, server.sync(account, next.request));
  assert.equal(S.pendingSummary(state).quotaHeld, 1);
  // 저장해 둔 상태를 다시 읽어도 보류 정보가 유지됩니다.
  state = S.validateState(copy(state));
  // 다른 항목을 지워 공간이 생기면 보류했던 변경을 다시 보냅니다.
  state = exchange(server, S.stage(state, data([todo('One edited', 't1'), todo('Three', 't3')])));
  state = exchange(server, state);
  assert.equal(S.pendingCount(state), 0);
  assert.deepEqual(S.pendingSummary(state).quotaHeld, 0);
  assert.deepEqual([...server.profile(account).rows.values()].filter(row => row.data).map(row => row.id).sort(), ['t1', 't3']);
});
test('Editing a held item retries it once with the new content', () => {
  const server = new QuotaServer(1);
  let state = exchange(server, fresh(data([todo('One', 't1'), todo('Two', 't2')])));
  assert.equal(S.pendingSummary(state).quotaHeld, 1);
  state = S.stage(state, data([todo('One', 't1'), todo('Two shorter', 't2')]));
  assert.deepEqual(S.prepare(state).request.ops.map(op => op.id), ['t2']);
});
test('A deletion made after a quota-rejected edit is still sent, not held', () => {
  // 가득 찬 계정에서 항목을 키운 변경이 응답을 기다리는 동안 사용자가 그 항목을 지운 경우
  const server = new Server();
  let state = exchange(server, fresh(data([todo('Small', 't1')])));
  state = S.stage(state, data([todo('Grown '.repeat(50), 't1')]));
  const grow = S.prepare(state);
  state = S.stage(grow.state, data([]));                       // 응답 전에 삭제
  const op = grow.request.ops[0];
  const rejected = { acks: [{ opId: op.opId, kind: op.kind, id: op.id, revision: null, conflictId: null, rejected: 'quota' }],
    changes: [], cursor: grow.request.cursor, hasMore: false,
    usage: { items: 1, bytes: 100, rows: 1, maxItems: 1, maxBytes: 100, maxRows: 10 } };
  state = S.accept(state, rejected);
  assert.equal(S.pendingSummary(state).quotaHeld, 0, 'a newer deletion must not be held');
  const next = S.prepare(state);
  assert.deepEqual(next.request.ops.map(o => [o.id, o.data]), [['t1', null]]);
});
test('Malformed quota acknowledgements are rejected', () => {
  const prepared = S.prepare(fresh(data([todo('One', 't1')])));
  const op = prepared.request.ops[0];
  const bad = { acks: [{ opId: op.opId, kind: op.kind, id: op.id, revision: 3, conflictId: null, rejected: 'quota' }], changes: [], cursor: 0, hasMore: false };
  assert.throws(() => S.accept(prepared.state, bad), /Invalid operation acknowledgement/);
  assert.throws(() => S.validateState({ ...copy(prepared.state), quotaHeld: [7] }), /Invalid/);
});
// 0.1.7 반복: repeat 값은 다섯 가지 그대로 두고 새 칸(repeatWeekdays·repeatLastDay, 할 일의 repeat·doneOn)만 더합니다.
const repeatTasks = [
  { id: 'rt-week', title: 'Synthetic stretch', done: false, due: '2026-11-02', repeat: 'weekly', repeatInterval: 1, repeatUntil: '2026-12-31',
    repeatWeekdays: [1, 3, 5], doneOn: { '2026-11-02': Date.UTC(2026, 10, 2) } },
  { id: 'rt-month', title: 'Synthetic card bill', done: false, due: '2026-11-30', repeat: 'monthly', repeatInterval: 1, repeatUntil: null, repeatLastDay: true, doneOn: {} },
];
const repeatEvents = [
  { id: 're-week', title: 'Synthetic wake', allDay: false, timeType: 'point', start: '2026-11-04T07:00', end: '2026-11-04T07:00',
    repeat: 'weekly', repeatInterval: 1, repeatUntil: null, repeatWeekdays: [1, 2, 3, 4, 5], exceptions: [], doneOn: {} },
  { id: 're-month', title: 'Synthetic rent', allDay: true, timeType: 'allDay', start: '2026-11-30', end: '2026-11-30',
    repeat: 'monthly', repeatInterval: 1, repeatUntil: null, repeatLastDay: true, exceptions: [], doneOn: {} },
];
test('0.1.7 repeat fields on tasks and events pass the sync check and reach another device unchanged', () => {
  const server = new Server();
  const state = exchange(server, fresh(data(repeatTasks, { events: repeatEvents })));
  assert.equal(S.pendingCount(state), 0);
  const second = exchange(server, fresh(data()));
  assert.deepEqual(visible(second).todos, repeatTasks);
  assert.deepEqual(visible(second).events, repeatEvents);
  // 새 반복 종류 값은 0.1.6과 서버가 거절하므로 쓰지 않습니다(여러 요일·말일을 새 칸에 두는 이유).
  // 그런 항목은 이 PC에 보류되고 서버로 보내지지 않습니다.
  const held = S.stage(state, data(repeatTasks, { events: [{ ...repeatEvents[0], repeat: 'weekdays' }, repeatEvents[1]] }));
  assert.deepEqual(S.heldItems(held).map(i => [i.kind, i.label]), [['events', 'Synthetic wake']]);
  assert.equal(S.pendingCount(held), 0);
});
// N번째 요일(repeatNth)·음력 매년(repeatLunar)도 0.1.7 규칙대로 새 칸만 더하므로 동기화 검사를 그대로 통과합니다.
test('Nth-weekday and lunar yearly repeat fields pass the sync check and reach another device unchanged', () => {
  const tasks = [
    { id: 'rt-nth', title: 'Synthetic book club', done: false, due: '2026-11-27', repeat: 'monthly', repeatInterval: 1, repeatUntil: null, repeatNth: -1, doneOn: {} },
    { id: 'rt-lunar', title: 'Synthetic memorial', done: false, due: '2027-04-09', repeat: 'yearly', repeatInterval: 1, repeatUntil: null, repeatLunar: true, doneOn: {} },
  ];
  const events = [
    { id: 're-nth', title: 'Synthetic team sync', allDay: false, timeType: 'range', start: '2026-12-07T10:00', end: '2026-12-07T11:00',
      repeat: 'monthly', repeatInterval: 2, repeatUntil: null, repeatNth: 1, exceptions: ['2027-02-01'], doneOn: {} },
    { id: 're-lunar', title: 'Synthetic family dinner', allDay: true, timeType: 'allDay', start: '2027-04-09', end: '2027-04-09',
      repeat: 'yearly', repeatInterval: 1, repeatUntil: null, repeatLunar: true, exceptions: [], doneOn: {} },
  ];
  const server = new Server();
  const state = exchange(server, fresh(data(tasks, { events })));
  assert.equal(S.pendingCount(state), 0);
  assert.deepEqual(S.heldItems(state), []);
  const second = exchange(server, fresh(data()));
  assert.deepEqual(visible(second).todos, tasks);
  assert.deepEqual(visible(second).events, events);
});
console.log(passed + ' offline sync core checks passed');
