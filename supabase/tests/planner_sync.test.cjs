// Isolated PostgreSQL-compatible engine; no production Supabase requests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { PGlite } = require('../../node_modules/@electric-sql/pglite');
const S = require('../../desktop/renderer/sync-core');
const account = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const device = crypto.randomUUID();
const operation = (kind, id, data, baseRevision = 0) => ({ opId: crypto.randomUUID(), kind, id, data, baseRevision });
let passed = 0;
(async () => {
  const db = new PGlite();
  async function test(name, run) { await run(); passed++; console.log('PASS', name); }
  async function as(user, role = 'authenticated') {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user || '']);
    await db.exec('set role ' + role);
  }
  async function sync(ops = [], cursor = 0, limit = 100, useDevice = device) {
    return (await db.query('select public.planner_sync($1::uuid,$2::bigint,$3::jsonb,$4::integer) as value', [useDevice, cursor, JSON.stringify(ops), limit])).rows[0].value;
  }
  async function conflicts() {
    return (await db.query('select public.planner_sync_list_conflicts() as value')).rows[0].value;
  }
  async function newAccount() {
    const id = crypto.randomUUID();
    await db.exec('reset role');
    await db.query('insert into auth.users values ($1)', [id]);
    await as(id);
    return id;
  }
  async function exchange(prepared) {
    const { ops, cursor, limit, deviceId } = prepared.request;
    return S.accept(prepared.state, await sync(ops, cursor, limit, deviceId));
  }
  try {
    await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;
      insert into auth.users values('${account}'),('${other}');`);
    // 운영과 같이 004 다음에 005(용량 제한·처리 기록 해시)까지 적용한 상태에서 기존 동작을 검사합니다.
    const migration = ['004_planner_sync.sql', '005_planner_sync_quota.sql']
      .map(name => fs.readFileSync(path.join(__dirname, '../migrations', name), 'utf8')).join('\n');
    await db.exec(migration);
    await test('Anonymous users cannot call sync or read planner tables', async () => {
      await as(null, 'anon');
      await assert.rejects(sync(), /permission denied/);
      await assert.rejects(db.query('select * from public.planner_sync_items'), /permission denied/);
      await assert.rejects(db.query('select * from public.planner_sync_conflicts'), /permission denied/);
    });
    await test('An authenticated role without a verified account identity is rejected', async () => {
      await as(null); await assert.rejects(sync(), /planner_login_required/);
    });
    let first, firstResponse;
    await test('Private sync creates an item and emits a cursor and acknowledgement', async () => {
      await as(account); first = operation('todos', 'task-1', { id: 'task-1', title: 'Original' });
      firstResponse = await sync([first]);
      assert.equal(firstResponse.acks[0].revision, 1); assert.equal(firstResponse.cursor, 1);
      assert.equal(firstResponse.changes[0].data.title, 'Original');
      assert.equal(firstResponse.hasMore, false);
    });
    await test('A committed operation can be retried without duplicating its revision', async () => {
      const retry = await sync([first]);
      assert.deepEqual(retry, firstResponse);
      await assert.rejects(sync([{ ...first, data: { id: 'task-1', title: 'Reused ID attack' } }]), /planner_operation_reused/);
      await assert.rejects(sync([first], 0, 100, crypto.randomUUID()), /planner_operation_reused/);
    });
    await test('Direct table writes are forbidden and account B cannot read account A data', async () => {
      await assert.rejects(db.query("update public.planner_sync_items set data='{}'::jsonb"), /permission denied/);
      await as(other); assert.deepEqual((await sync()).changes, []);
      assert.deepEqual(await conflicts(), []);
      await as(account);
    });
    await test('A stale concurrent edit preserves both versions in a private conflict record', async () => {
      await sync([operation('todos', 'task-1', { id: 'task-1', title: 'Device A' }, 1)]);
      const response = await sync([operation('todos', 'task-1', { id: 'task-1', title: 'Device B' }, 1)], 1, 100, crypto.randomUUID());
      assert(response.acks[0].conflictId);
      const rows = await conflicts(); assert.equal(rows.length, 1);
      assert.equal(rows[0].current_data.title, 'Device A'); assert.equal(rows[0].incoming_data.title, 'Device B');
      assert.equal(rows[0].current_revision, 2); assert.equal(rows[0].base_revision, 1);
      await as(other);
      assert.deepEqual(await conflicts(), []);
      assert.deepEqual((await db.query('select * from public.planner_sync_conflicts')).rows, []);
      await as(account);
    });
    await test('Every device sees its own account conflict count while another account sees zero', async () => {
      const firstDevice = await sync([], 0, 100, device);
      const anotherDevice = await sync([], 0, 100, crypto.randomUUID());
      assert.equal(firstDevice.conflictCount, 1);
      assert.equal(anotherDevice.conflictCount, 1);
      assert(Number.isSafeInteger(anotherDevice.conflictCount));
      await as(other);
      assert.equal((await sync([], 0, 100, crypto.randomUUID())).conflictCount, 0);
      await as(account);
    });
    await test('Tombstones are retained and a stale edit after deletion preserves the deletion in a conflict', async () => {
      let response = await sync([operation('todos', 'task-1', null, 3)], 3);
      assert.equal(response.changes[0].data, null);
      response = await sync([operation('todos', 'task-1', { id: 'task-1', title: 'Offline after delete' }, 3)], 4);
      assert(response.acks[0].conflictId);
      const rows = await conflicts(); assert(rows.some(row => row.current_data === null && row.incoming_data?.title === 'Offline after delete'));
    });
    await test('Pages advance monotonically while operations beyond the first page are still acknowledged', async () => {
      const ops = Array.from({ length: 4 }, (_, i) => operation('todos', 'page-' + i, { id: 'page-' + i, title: 'Page' }));
      let response = await sync(ops, 5, 1);
      assert.equal(response.acks.length, 4); assert.equal(response.cursor, 6); assert.equal(response.hasMore, true);
      const seen = [response.changes[0].id];
      while (response.hasMore) { response = await sync([], response.cursor, 1); seen.push(...response.changes.map(row => row.id)); }
      assert.deepEqual(seen, ['page-0', 'page-1', 'page-2', 'page-3']);
    });
    await test('Practice and missed-day payloads retain parent IDs without destructive foreign-key cascades', async () => {
      const response = await sync([
        operation('goalRecords', 'r1', { id: 'r1', activityId: 'removed-goal', date: '2026-11-13' }),
        operation('goalDays', 'removed-goal|2026-11-13', { goalId: 'removed-goal', date: '2026-11-13', status: 'missed' })
      ], 9);
      assert.equal(response.changes.length, 2);
      assert.equal(response.changes[1].data.goalId, 'removed-goal');
    });
    await test('Malformed operations and dates roll back an entire batch without applying the valid prefix', async () => {
      const prefix = operation('todos', 'rollback', { id: 'rollback', title: 'Must not commit' });
      await assert.rejects(sync([prefix, operation('goalDays', 'g|2026-02-30', { goalId: 'g', date: '2026-02-30', status: 'missed' })]), /planner_invalid_record_date/);
      const after = await sync([], 11); assert.equal(after.cursor, 11); assert.deepEqual(after.changes, []);
      await assert.rejects(sync([operation('todos', 'wrong', { id: 'different' })]), /planner_item_id_mismatch/);
      await assert.rejects(sync([operation('settings', 'private', { id: 'private' })]), /planner_invalid_item_key/);
      await assert.rejects(sync([{ ...prefix, id: 123 }]), /planner_invalid_operation/);
      await assert.rejects(sync([prefix, prefix]), /planner_invalid_operation/);
    });
    await test('Oversized input, invalid page bounds and a cursor ahead of the server are rejected', async () => {
      await assert.rejects(sync([operation('todos', 'huge', { id: 'huge', title: 'x'.repeat(200001) })]), /planner_invalid_item_data/);
      await assert.rejects(sync([], 0, 0), /planner_invalid_request/);
      await assert.rejects(sync([], 0, 501), /planner_invalid_request/);
      await assert.rejects(sync([], 99999), /planner_cursor_ahead/);
    });
    await test('Malformed event times, category fields and scalar titles cannot enter private storage', async () => {
      await assert.rejects(sync([operation('events', 'bad', { id: 'bad', title: 'Broken', start: '2026-02-30T09:00' })]), /planner_invalid_event_time/);
      await assert.rejects(sync([operation('events', 'bad', { id: 'bad', title: 'Broken', start: '2026-11-13T09:00', end: '2026-11-13T25:00' })]), /planner_invalid_event_time/);
      await assert.rejects(sync([operation('events', 'bad', { id: 'bad', title: 'Backwards', start: '2026-11-13T10:00', end: '2026-11-13T09:00' })]), /planner_invalid_event_time/);
      await assert.rejects(sync([operation('events', 'bad', { id: 'bad', title: 'Not point', start: '2026-11-13T10:00', end: '2026-11-13T11:00', timeType: 'point' })]), /planner_invalid_event_time/);
      await assert.rejects(sync([operation('categories', 'bad', { id: 'bad', color: '#abcdef' })]), /planner_invalid_category_fields/);
      await assert.rejects(sync([operation('todos', 'bad', { id: 'bad', title: 42 })]), /planner_invalid_text_field/);
      assert.deepEqual((await sync([], 11)).changes, []);
    });
    await test('0.1.7 repeat fields on tasks and events pass the 004 validation unchanged; a new repeat kind is still rejected', async () => {
      // 여러 요일·말일·반복 할 일은 새 칸으로만 더하므로 SQL을 바꾸지 않아도 됩니다.
      const task = { id: 'repeat-task', title: 'Synthetic stretch', done: false, due: '2026-11-02', repeat: 'weekly', repeatInterval: 1,
        repeatUntil: '2026-12-31', repeatWeekdays: [1, 3, 5], doneOn: { '2026-11-02': 1793577600000 } };
      const monthEnd = { id: 'repeat-bill', title: 'Synthetic card bill', done: false, due: '2026-11-30', repeat: 'monthly', repeatInterval: 1,
        repeatUntil: null, repeatLastDay: true, doneOn: {} };
      const event = { id: 'repeat-event', title: 'Synthetic wake', allDay: false, timeType: 'point', start: '2026-11-04T07:00', end: '2026-11-04T07:00',
        repeat: 'weekly', repeatInterval: 1, repeatUntil: null, repeatWeekdays: [1, 2, 3, 4, 5], exceptions: [], doneOn: {} };
      const lastDay = { id: 'repeat-rent', title: 'Synthetic rent', allDay: true, timeType: 'allDay', start: '2026-11-30', end: '2026-11-30',
        repeat: 'monthly', repeatInterval: 1, repeatUntil: null, repeatLastDay: true, exceptions: [] };
      await newAccount();
      const response = await sync([operation('todos', task.id, task), operation('todos', monthEnd.id, monthEnd),
        operation('events', event.id, event), operation('events', lastDay.id, lastDay)]);
      assert.equal(response.acks.length, 4);
      const stored = Object.fromEntries(response.changes.map((c) => [c.id, c.data]));
      assert.deepEqual([stored[task.id], stored[monthEnd.id], stored[event.id], stored[lastDay.id]], [task, monthEnd, event, lastDay]);
      await assert.rejects(sync([operation('events', 'repeat-new-kind', { ...event, id: 'repeat-new-kind', repeat: 'weekdays' })], response.cursor), /planner_invalid/);
    });
    await test('Nth-weekday and lunar yearly repeat fields pass the 004 validation unchanged without SQL changes', async () => {
      // N번째 요일(repeatNth)·음력 매년(repeatLunar)은 repeat 값(monthly·yearly)은 그대로 두고 새 칸만 더합니다.
      const nthTask = { id: 'nth-task', title: 'Synthetic book club', done: false, due: '2026-11-27', repeat: 'monthly', repeatInterval: 1,
        repeatUntil: null, repeatNth: -1, doneOn: {} };
      const lunarTask = { id: 'lunar-task', title: 'Synthetic memorial', done: false, due: '2027-04-09', repeat: 'yearly', repeatInterval: 1,
        repeatUntil: null, repeatLunar: true, doneOn: {} };
      const nthEvent = { id: 'nth-event', title: 'Synthetic team sync', allDay: false, timeType: 'range', start: '2026-12-07T10:00', end: '2026-12-07T11:00',
        repeat: 'monthly', repeatInterval: 2, repeatUntil: null, repeatNth: 1, exceptions: ['2027-02-01'], doneOn: {} };
      const lunarEvent = { id: 'lunar-event', title: 'Synthetic family dinner', allDay: true, timeType: 'allDay', start: '2027-04-09', end: '2027-04-09',
        repeat: 'yearly', repeatInterval: 1, repeatUntil: null, repeatLunar: true, exceptions: [] };
      await newAccount();
      const response = await sync([operation('todos', nthTask.id, nthTask), operation('todos', lunarTask.id, lunarTask),
        operation('events', nthEvent.id, nthEvent), operation('events', lunarEvent.id, lunarEvent)]);
      assert.equal(response.acks.length, 4);
      assert.deepEqual(response.acks.map((a) => a.rejected || null), [null, null, null, null]);
      const stored = Object.fromEntries(response.changes.map((c) => [c.id, c.data]));
      assert.deepEqual([stored[nthTask.id], stored[lunarTask.id], stored[nthEvent.id], stored[lunarEvent.id]], [nthTask, lunarTask, nthEvent, lunarEvent]);
    });
    await test('The JS journal and actual SQL RPC agree across lost ACK, later edits and paged pulls', async () => {
      let state = S.createState({ accountId: other, deviceId: crypto.randomUUID(), data: { todos: [{ id: 'e2e', title: 'One' }] } });
      await as(other);
      const prepared = S.prepare(state, { limit: 1 }); state = prepared.state;
      await sync(prepared.request.ops, prepared.request.cursor, prepared.request.limit, state.deviceId);
      state = S.stage(state, { todos: [{ id: 'e2e', title: 'Two' }] });
      state = S.validateState(JSON.parse(JSON.stringify(state)));
      const retry = S.prepare(state);
      state = S.accept(retry.state, await sync(retry.request.ops, retry.request.cursor, retry.request.limit, state.deviceId));
      assert.equal(S.materialize(state).todos[0].title, 'Two');
      const next = S.prepare(state);
      state = S.accept(next.state, await sync(next.request.ops, next.request.cursor, next.request.limit, state.deviceId));
      assert.equal(S.pendingCount(state), 0); assert.equal(state.cursor, 2); assert.deepEqual(await conflicts(), []);
    });
    await test('Reapplying the migration preserves existing private data and RLS', async () => {
      await db.exec('reset role'); await db.exec(migration); await as(other);
      assert.equal((await sync()).changes[0].data.title, 'Two');
      await assert.rejects(db.query('select * from public.planner_sync_receipts'), /permission denied/);
    });
    await test('Large valid datasets are paged by bytes as well as row count without losing cursor progress', async () => {
      const rows = Array.from({ length: 18 }, (_, i) => operation('todos', 'large-' + i, { id: 'large-' + i, title: 'Large task', memo: 'x'.repeat(190000) }));
      let response = await sync(rows, 2, 100), received = response.changes.length;
      assert.equal(response.acks.length, rows.length); assert(response.changes.length < rows.length); assert(response.hasMore);
      assert(Buffer.byteLength(JSON.stringify(response)) < 4 * 1024 * 1024);
      while (response.hasMore) {
        response = await sync([], response.cursor, 100); received += response.changes.length;
        assert(Buffer.byteLength(JSON.stringify(response)) < 4 * 1024 * 1024);
      }
      assert.equal(received, rows.length); assert.equal(response.cursor, 20);
    });
    await test('Client and SQL agree at the exact item byte limit including Korean text and exponent notation', async () => {
      const id = await newAccount();
      const item = { id: 'size-limit', title: '연습', memo: '', extra: [1e-7, -1.25e21, '쉼표, 콜론: 🌱'] };
      const bytes = (await db.query('select octet_length($1::jsonb::text) as size', [JSON.stringify(item)])).rows[0].size;
      item.memo = 'x'.repeat(200000 - bytes);
      let state = S.createState({ accountId: id, deviceId: crypto.randomUUID(), data: { todos: [item] } });
      const atLimit = S.prepare(state);
      assert.equal(atLimit.request.ops.length, 1);
      state = await exchange(atLimit);
      const larger = { ...item, memo: item.memo + 'x' }, small = { id: 'normal', title: '짧은 할 일' };
      await assert.rejects(sync([operation('todos', larger.id, larger)]), /planner_invalid_item_data/);
      const aboveLimit = S.prepare(S.stage(state, { todos: [larger, small] }));
      assert.deepEqual(aboveLimit.request.ops.map(op => op.id), [small.id]);
      state = await exchange(aboveLimit);
      assert.equal(S.pendingSummary(state).oversizedItems.length, 1);
      const short = { ...item, memo: '줄였어요' };
      state = await exchange(S.prepare(S.stage(state, { todos: [short, small] })));
      assert.equal(S.pendingCount(state), 0);
      const rows = (await sync()).changes;
      assert.deepEqual(rows.find(row => row.id === item.id).data, short);
      assert.deepEqual(rows.find(row => row.id === small.id).data, small);
    });
    await test('Concurrent first imports reuse SQL receipts and preserve removed defaults after a lost response', async () => {
      const id = await newAccount(), stock = S.defaultCategories();
      const firstRead = categories => S.prepare(S.createState({ accountId: id, deviceId: crypto.randomUUID(), data: { categories } }));
      let a = await exchange(firstRead(stock.slice(0, 2)));
      const delayed = S.prepare(await exchange(firstRead(stock)));
      a = await exchange(S.prepare(a));
      const renamed = { ...stock[0], name: '동아리' };
      a = await exchange(S.prepare(S.stage(a, { categories: [renamed] })));
      await sync(delayed.request.ops, delayed.request.cursor, delayed.request.limit, delayed.request.deviceId);
      const b = await exchange(S.prepare(S.validateState(JSON.parse(JSON.stringify(delayed.state)))));
      assert.deepEqual(S.materialize(a).categories, [renamed]);
      assert.deepEqual(S.materialize(b).categories, [renamed]);
      assert.equal(a.cursor, b.cursor); assert.deepEqual(await conflicts(), []);
    });
    console.log(passed + ' private planner SQL checks passed');
  } finally { await db.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
