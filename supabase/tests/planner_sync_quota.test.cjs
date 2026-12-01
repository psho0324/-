// 005 마이그레이션: 계정별 용량 제한, 처리 기록(receipts)의 해시 저장·정리, 재전송 안전.
// 격리된 PGlite만 사용하며 운영 Supabase에 요청하지 않습니다. 모든 자료는 가짜입니다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { PGlite } = require('../../node_modules/@electric-sql/pglite');
const S = require('../../desktop/renderer/sync-core');
const migration = (name) => fs.readFileSync(path.join(__dirname, '../migrations', name), 'utf8');
const operation = (kind, id, data, baseRevision = 0) => ({ opId: crypto.randomUUID(), kind, id, data, baseRevision });
const todo = (id, title = 'Synthetic task', extra = {}) => ({ id, title, ...extra });
let passed = 0;

(async () => {
  const db = new PGlite();
  const test = async (name, run) => { await run(); passed++; console.log('PASS', name); };
  async function as(user, role = 'authenticated') {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user || '']);
    await db.exec('set role ' + role);
  }
  async function admin(sql, params) { await db.exec('reset role'); return db.query(sql, params); }
  const DEVICE = crypto.randomUUID(); // 재전송은 같은 기기에서 같은 작업을 다시 보내는 것입니다.
  async function sync(ops = [], cursor = 0, limit = 100, device = DEVICE) {
    return (await db.query('select public.planner_sync($1::uuid,$2::bigint,$3::jsonb,$4::integer) as value', [device, cursor, JSON.stringify(ops), limit])).rows[0].value;
  }
  async function newAccount() {
    const id = crypto.randomUUID();
    await admin('insert into auth.users values ($1)', [id]);
    await as(id);
    return id;
  }
  async function setLimits(values) {
    const sets = Object.entries(values).map(([key, value]) => `${key}=${Number(value)}`).join(',');
    await admin(`update public.planner_sync_limits set ${sets}`);
  }
  const defaults = { max_items: 20000, max_bytes: 20971520, max_rows: 100000, receipt_days: 90 };

  try {
    await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(migration('004_planner_sync.sql'));

    // 004만 적용된 운영 상태에서 만든 자료와 처리 기록
    const before = await newAccount();
    const early = operation('todos', 'early', todo('early', 'Synthetic before quota'));
    const earlyAck = await sync([early]);                            // revision 1
    await sync([operation('todos', 'gone', todo('gone'))], 1);       // revision 2
    await sync([operation('todos', 'gone', null, 2)], 2);            // revision 3: 삭제 표시(tombstone)

    await db.exec('reset role');
    await db.exec(migration('005_planner_sync_quota.sql'));

    await test('005 keeps existing items and turns stored receipts into hashes without breaking retries', async () => {
      const columns = (await admin("select column_name from information_schema.columns where table_schema='public' and table_name='planner_sync_receipts'")).rows.map(r => r.column_name);
      assert.ok(!columns.includes('fingerprint'), 'full fingerprint column must be removed');
      assert.ok(columns.includes('fingerprint_hash'));
      const stored = (await admin('select * from public.planner_sync_receipts')).rows;
      assert.ok(stored.length >= 3);
      for (const row of stored) assert.match(row.fingerprint_hash, /^[0-9a-f]{64}$/);
      assert.ok(!JSON.stringify(stored).includes('Synthetic before quota'), 'receipts must not keep item data');
      await as(before);
      const retry = await sync([early]);
      assert.deepEqual(retry.acks, earlyAck.acks, 'a pre-migration operation retries to the same acknowledgement');
      await assert.rejects(sync([{ ...early, data: todo('early', 'Changed payload') }]), /planner_operation_reused/);
    });

    await test('Usage counters are rebuilt from stored items (live items, bytes, rows with tombstones)', async () => {
      const head = (await admin('select item_count,data_bytes,row_count from public.planner_sync_heads where user_id=$1', [before])).rows[0];
      const bytes = (await admin("select octet_length(data::text) as n from public.planner_sync_items where user_id=$1 and id='early'", [before])).rows[0].n;
      assert.deepEqual([Number(head.item_count), Number(head.data_bytes), Number(head.row_count)], [1, Number(bytes), 2]);
      await as(before);
      const usage = (await sync([], 3)).usage;
      assert.deepEqual(usage, { items: 1, bytes: Number(bytes), rows: 2, maxItems: defaults.max_items, maxBytes: defaults.max_bytes, maxRows: defaults.max_rows });
    });

    await test('New receipts store only a hash and the acknowledgement, never the item data', async () => {
      const id = await newAccount();
      await sync([operation('todos', 'secret', todo('secret', 'Synthetic private memo text', { memo: 'Synthetic memo body' }))]);
      const rows = (await admin('select * from public.planner_sync_receipts where user_id=$1', [id])).rows;
      assert.equal(rows.length, 1);
      assert.ok(!JSON.stringify(rows).includes('Synthetic'), JSON.stringify(rows));
      assert.deepEqual(Object.keys(rows[0].result).sort(), ['conflictId', 'id', 'kind', 'opId', 'revision']);
    });

    await test('Operations past the item limit are rejected one by one while the rest commit and pulls continue', async () => {
      await newAccount();
      await setLimits({ max_items: 3 });
      const ops = ['a', 'b', 'c', 'd', 'e'].map(id => operation('todos', id, todo(id)));
      const response = await sync(ops);
      assert.deepEqual(response.acks.map(a => a.rejected || a.revision), [1, 2, 3, 'quota', 'quota']);
      assert.deepEqual(response.acks.slice(3).map(a => [a.revision, a.conflictId]), [[null, null], [null, null]]);
      assert.deepEqual(response.changes.map(c => c.id), ['a', 'b', 'c']);
      assert.deepEqual([response.usage.items, response.usage.maxItems], [3, 3]);
      // 같은 요청을 다시 보내면 같은 결과(적용된 것은 같은 확인, 거절된 것은 다시 거절)
      const again = await sync(ops);
      assert.deepEqual(again.acks, response.acks);
      // 하나를 지우면 거절됐던 같은 작업이 한 번만 적용됩니다.
      const freed = await sync([operation('todos', 'a', null, 1), ops[3]], 3);
      assert.deepEqual(freed.acks.map(a => a.rejected || a.revision), [4, 5]);
      const repeat = await sync([ops[3]], 5);
      assert.deepEqual(repeat.acks, [freed.acks[1]]);
      await setLimits(defaults);
    });

    await test('The byte limit rejects growth but always allows deletions and smaller edits', async () => {
      await newAccount();
      const big = operation('todos', 'big', todo('big', 'Synthetic', { memo: 'x'.repeat(5000) }));
      const first = await sync([big]);
      await setLimits({ max_bytes: 3000 }); // 운영자가 한도를 낮춰 이미 넘은 상태
      const grow = await sync([operation('todos', 'big', todo('big', 'Synthetic', { memo: 'x'.repeat(6000) }), 1)], 1);
      assert.equal(grow.acks[0].rejected, 'quota');
      const small = await sync([operation('todos', 'big', todo('big', 'Synthetic', { memo: 'short' }), 1)], 1);
      assert.equal(small.acks[0].revision, 2);
      assert.ok(small.usage.bytes < 3000);
      assert.equal(first.acks[0].revision, 1);
      await setLimits(defaults);
    });

    await test('The row limit counts deletion tombstones so repeated create-delete cannot grow storage forever', async () => {
      await newAccount();
      await setLimits({ max_rows: 2 });
      const r = await sync([operation('todos', 'x1', todo('x1')), operation('todos', 'x2', todo('x2')), operation('todos', 'x3', todo('x3'))]);
      assert.deepEqual(r.acks.map(a => a.rejected || a.revision), [1, 2, 'quota']);
      const deleted = await sync([operation('todos', 'x1', null, 1)], 2);
      assert.equal(deleted.acks[0].revision, 3, 'deleting keeps the row as a tombstone and is always allowed');
      assert.equal((await sync([operation('todos', 'x4', todo('x4'))], 3)).acks[0].rejected, 'quota');
      await setLimits(defaults);
    });

    await test('Old receipts are cleaned up for the caller and by the administrator function only', async () => {
      const a = await newAccount();
      const oldOp = operation('todos', 'old', todo('old'));
      await sync([oldOp]);
      const b = await newAccount();
      await sync([operation('todos', 'keep', todo('keep'))]);
      await admin("update public.planner_sync_receipts set created_at=now()-interval '120 days'");
      await as(a); await sync([], 1);
      const left = (await admin('select user_id from public.planner_sync_receipts where user_id in ($1,$2)', [a, b])).rows.map(r => r.user_id);
      assert.deepEqual(left, [b], 'only the calling account is pruned during sync');
      await as(b);
      await assert.rejects(db.query('select public.planner_sync_prune_receipts()'), /permission denied/);
      const removed = (await admin('select public.planner_sync_prune_receipts() as n')).rows[0].n;
      assert.ok(Number(removed) >= 1);
      assert.equal((await admin('select count(*)::int as n from public.planner_sync_receipts where user_id=$1', [b])).rows[0].n, 0);
    });

    await test('Limits are private to the service: users cannot read or change them', async () => {
      await as(before);
      await assert.rejects(db.query('select * from public.planner_sync_limits'), /permission denied/);
      await assert.rejects(db.query('update public.planner_sync_limits set max_items=1'), /permission denied/);
      await as(null, 'anon');
      await assert.rejects(db.query('select * from public.planner_sync_limits'), /permission denied/);
    });

    await test('Reapplying 005 keeps counters, hashes and limits', async () => {
      await setLimits({ max_items: 12345 });
      const head = (await admin('select item_count,data_bytes,row_count from public.planner_sync_heads where user_id=$1', [before])).rows[0];
      await db.exec('reset role');
      await db.exec(migration('005_planner_sync_quota.sql'));
      assert.deepEqual((await admin('select item_count,data_bytes,row_count from public.planner_sync_heads where user_id=$1', [before])).rows[0], head);
      assert.equal((await admin('select max_items from public.planner_sync_limits')).rows[0].max_items, 12345);
      await setLimits(defaults);
    });

    await test('The JS client holds quota-rejected items, keeps syncing the rest and retries after space is freed', async () => {
      const id = await newAccount();
      await setLimits({ max_items: 2 });
      const exchange = async (state) => {
        const prepared = S.prepare(state);
        const { ops, cursor, limit, deviceId } = prepared.request;
        return S.accept(prepared.state, await sync(ops, cursor, limit, deviceId));
      };
      let state = S.createState({ accountId: id, deviceId: crypto.randomUUID(), data: { todos: [todo('t1'), todo('t2'), todo('t3')] } });
      state = await exchange(state);
      const summary = S.pendingSummary(state);
      assert.equal(summary.quotaHeld, 1);
      assert.equal(summary.sendable, 0);
      assert.equal(S.materialize(state).todos.length, 3, 'the held item stays on this PC');
      // 다른 변경(수정)은 계속 동기화되고, 보류한 항목은 공간이 없으니 다시 보내지 않습니다.
      // 수정은 내용을 늘려 사용량이 줄지 않게 합니다(줄면 보류 항목을 다시 시도하는 것이 정상 동작).
      state = S.stage(state, { todos: [todo('t1', 'Synthetic task, edited and longer'), todo('t2'), todo('t3')] });
      const prepared = S.prepare(state);
      assert.deepEqual(prepared.request.ops.map(op => op.id), ['t1']);
      state = S.accept(prepared.state, await sync(prepared.request.ops, prepared.request.cursor, prepared.request.limit, prepared.request.deviceId));
      assert.equal(S.pendingSummary(state).quotaHeld, 1);
      // 하나를 지우면 사용량이 줄어 보류한 항목을 다시 보냅니다.
      state = await exchange(S.stage(state, { todos: [todo('t1', 'Synthetic task, edited and longer'), todo('t3')] }));
      state = await exchange(state);
      assert.equal(S.pendingCount(state), 0);
      assert.deepEqual((await sync()).changes.filter(c => c.data).map(c => c.id).sort(), ['t1', 't3']);
      await setLimits(defaults);
    });

    await test('A deletion made while a growing edit was rejected for space still reaches the server', async () => {
      const id = await newAccount();
      const exchangePrepared = async (prepared) => {
        const { ops, cursor, limit, deviceId } = prepared.request;
        return S.accept(prepared.state, await sync(ops, cursor, limit, deviceId));
      };
      let state = S.createState({ accountId: id, deviceId: crypto.randomUUID(), data: { todos: [todo('t1')] } });
      state = await exchangePrepared(S.prepare(state));
      const used = Number((await admin('select data_bytes from public.planner_sync_heads where user_id=$1', [id])).rows[0].data_bytes);
      await setLimits({ max_bytes: used }); // 가득 찬 계정
      const grow = S.prepare(S.stage(state, { todos: [todo('t1', 'Synthetic task grown longer than the limit')] }));
      state = S.stage(grow.state, { todos: [] }); // 응답 전에 삭제
      const { ops, cursor, limit, deviceId } = grow.request;
      state = S.accept(state, await sync(ops, cursor, limit, deviceId));
      assert.equal(S.pendingSummary(state).quotaHeld, 0);
      state = await exchangePrepared(S.prepare(state));
      assert.equal(S.pendingCount(state), 0);
      await as(id);
      const row = (await sync()).changes.find(c => c.id === 't1');
      assert.equal(row.data, null, 'the other PCs must see the deletion');
      await setLimits(defaults);
    });

    console.log(passed + ' planner quota SQL checks passed');
  } finally { await db.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
