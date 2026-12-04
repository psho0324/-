// Pure offline journal. Persist each returned state before sending its request.
// No network, filesystem, account tokens, or device settings are stored here.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlannerSync = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const KINDS = Object.freeze(['events', 'todos', 'projects', 'categories', 'goalRecords', 'goalDays']);
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const MAX_REVISION = Number.MAX_SAFE_INTEGER;
  const MAX_ITEM_BYTES = 200000;
  // All devices use the same account-scoped SQL receipts when initializing a
  // virgin account. These v1 seed IDs and their payloads are immutable: a late
  // initializer then receives the original ACK instead of rewriting a category.
  const SEED_DEVICE = '00000000-0000-4000-8000-000000000000';
  const factoryCategories = [
    { id: 'c-work', name: '업무', color: '#3b82f6' },
    { id: 'c-personal', name: '개인', color: '#22a06b' },
    { id: 'c-health', name: '운동', color: '#f59e0b' },
    { id: 'c-study', name: '공부', color: '#8b5cf6' },
    { id: 'c-meet', name: '약속', color: '#ec4899' },
  ];
  const factoryIds = new Set(factoryCategories.map(category => category.id));
  const defaultCategories = () => clone(factoryCategories);
  function seedOperations() {
    return factoryCategories.map((category, index) => ({
      opId: '00000000-0000-4000-8000-00000000000' + (index + 1),
      kind: 'categories', id: category.id, baseRevision: 0, data: clone(category),
    }));
  }
  const own = (o, key) => Object.prototype.hasOwnProperty.call(o, key);
  const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const clone = value => JSON.parse(JSON.stringify(value));
  const keyOf = (kind, id) => JSON.stringify([kind, id]);
  const revision = value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_REVISION;
  const equal = (a, b) => stable(a) === stable(b);
  function stable(value) {
    if (value === undefined) return 'undefined';
    if (!value || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
  }
  function uuid() {
    let cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (!cryptoApi && typeof require === 'function') cryptoApi = require('node:crypto').webcrypto;
    if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
    if (!cryptoApi?.getRandomValues) throw new Error('Secure random identifiers are unavailable');
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
    const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }
  function utf8Length(text) {
    let count = 0;
    for (const char of text) {
      const code = char.codePointAt(0);
      count += code <= 127 ? 1 : code <= 2047 ? 2 : code <= 65535 ? 3 : 4;
    }
    return count;
  }
  // PostgreSQL enforces the limit on jsonb::text, which inserts a space
  // after each comma/colon and expands numbers written in exponential form.
  function itemBytes(value) {
    let extra = 0;
    const json = JSON.stringify(value, (_key, field) => {
      if (Array.isArray(field)) extra += Math.max(0, field.length - 1);
      else if (object(field)) extra += Math.max(0, 2 * Object.keys(field).length - 1);
      else if (typeof field === 'number') {
        const [digits, exponent] = String(Math.abs(field)).split('e');
        if (exponent) {
          const places = digits.replace('.', '').length;
          const expanded = Number(exponent) < 0 ? 1 - Number(exponent) + places : Math.max(places, 1 + Number(exponent));
          extra += expanded - (digits.length + 1 + exponent.length);
        }
      }
      return field;
    });
    return utf8Length(json) + extra;
  }
  const oversized = op => op.data !== null && itemBytes(op.data) > MAX_ITEM_BYTES;
  const USAGE_FIELDS = ['items', 'bytes', 'rows', 'maxItems', 'maxBytes', 'maxRows'];
  const validUsage = usage => object(usage) && USAGE_FIELDS.every(field => Number.isSafeInteger(usage[field]) && usage[field] >= 0);
  // PostgreSQL text/jsonb cannot store U+0000 and rejects the whole request, which would
  // stop every later sync. Imported files sometimes contain it, so it is removed from
  // keys and text before staging or sending. The character is invisible in the app.
  const hasNul = value => typeof value === 'string' && value.includes('\u0000');
  function withoutNul(value) {
    if (typeof value === 'string') return hasNul(value) ? value.replace(/\u0000/g, '') : value;
    if (Array.isArray(value)) return value.map(withoutNul);
    if (!object(value)) return value;
    const out = {};
    for (const [key, field] of Object.entries(value))
      Object.defineProperty(out, withoutNul(key), { value: withoutNul(field), enumerable: true, writable: true, configurable: true });
    return out;
  }
  const cleanOp = op => (op.data === null || !JSON.stringify(op.data).includes('\\u0000') ? op : { ...op, data: withoutNul(op.data) });
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T12:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && value.slice(0, 4) !== '0000';
  }
  function validDateTime(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d)?$/.test(value) && validDate(value.slice(0, 10));
  }
  // 항목 하나의 검사 실패에는 화면에 보여 줄 이유(reason)를 붙입니다. 동기화는 그 항목만 보류합니다.
  const bad = (message, reason) => Object.assign(new Error(message), { reason });
  function itemId(kind, data) {
    if (!object(data)) throw bad('A sync item must be an object', '항목 형식이 올바르지 않아요.');
    const id = kind === 'goalDays' ? data.goalId + '|' + data.date : data.id;
    if (typeof id !== 'string' || !id.trim() || id.length > 512) throw bad('Invalid sync item identifier', 'ID가 올바르지 않아요.');
    if (kind === 'goalDays' && (typeof data.goalId !== 'string' || !data.goalId.trim() || !validDate(data.date) || data.status !== 'missed'))
      throw bad('Invalid missed-day record', validDate(data.date) ? '실천일 기록이 올바르지 않아요.' : '날짜가 올바르지 않아요.');
    if (kind === 'goalRecords' && (typeof data.activityId !== 'string' || !data.activityId.trim() || !validDate(data.date)))
      throw bad('Invalid practice record', validDate(data.date) ? '실천 기록의 활동이 올바르지 않아요.' : '날짜가 올바르지 않아요.');
    return id;
  }
  function checkItem(kind, id, data) {
    if (!KINDS.includes(kind) || typeof id !== 'string' || !id.trim() || id.length > 512) throw new Error('Invalid sync item key');
    if (data !== null && itemId(kind, data) !== id) throw new Error('Sync item identifier does not match its data');
    if (data === null) return;
    for (const field of ['title', 'memo']) {
      if (own(data, field) && typeof data[field] !== 'string') throw bad('Invalid sync text field: ' + field, '제목이나 메모가 글자가 아니에요.');
    }
    for (const field of ['due', 'repeatUntil']) {
      if (data[field] != null && data[field] !== '' && !validDate(data[field]))
        throw bad('Invalid sync date field: ' + field, field === 'due' ? '마감 날짜가 올바르지 않아요.' : '반복 종료일이 올바르지 않아요.');
    }
    if (kind === 'events') {
      if (!validDateTime(data.start) || (own(data, 'end') && (!validDateTime(data.end) || data.end.length !== data.start.length)))
        throw bad('Invalid event start or end', '시작이나 끝 날짜·시각이 올바르지 않아요.');
      if (own(data, 'end') && data.end < data.start) throw bad('Inconsistent event time range', '끝나는 시각이 시작보다 빨라요.');
      if (own(data, 'end') && data.timeType === 'point' && data.end !== data.start)
        throw bad('Inconsistent event time range', '시각만 있는 일정인데 끝 시각이 시작과 달라요.');
      if (own(data, 'repeat') && !['none', 'daily', 'weekly', 'monthly', 'yearly'].includes(data.repeat)) throw bad('Invalid event repeat', '반복 설정을 알 수 없어요.');
      if (own(data, 'exceptions') && (!Array.isArray(data.exceptions) || data.exceptions.some(date => !validDate(date))))
        throw bad('Invalid event exceptions', '반복에서 뺀 날짜가 올바르지 않아요.');
      if (own(data, 'allDay') && typeof data.allDay !== 'boolean') throw bad('Invalid event all-day flag', '종일 설정이 올바르지 않아요.');
    }
    if (kind === 'todos' && own(data, 'done') && typeof data.done !== 'boolean') throw bad('Invalid task completion flag', '완료 표시가 올바르지 않아요.');
    if (kind === 'categories' && (typeof data.name !== 'string' || (own(data, 'color') && !/^#[0-9a-f]{3,8}$/i.test(data.color))))
      throw bad('Invalid category fields', '카테고리 이름이나 색이 올바르지 않아요.');
  }
  // held가 배열이면 검사에 걸린 항목을 던지지 않고 그 배열에 모읍니다(보류).
  // key는 그 항목이 가리는 기존 항목의 키예요. 중복이나 ID 문제처럼 가릴 항목이 없으면 null입니다.
  function extract(data, held = null) {
    if (!object(data)) throw new Error('Planner data must be an object');
    const rows = {};
    for (const kind of KINDS) {
      const items = data[kind] === undefined ? [] : data[kind];
      if (!Array.isArray(items)) throw new Error('Planner collection is not an array: ' + kind);
      items.forEach((raw, index) => {
        const item = withoutNul(clone(raw === undefined ? null : raw));
        let key = null;
        try {
          const id = itemId(kind, item);
          key = keyOf(kind, id);
          checkItem(kind, id, item);
          if (own(rows, key)) { key = null; throw bad('Duplicate sync item identifier: ' + kind, '같은 ID를 쓰는 항목이 또 있어요.'); }
          rows[key] = { kind, id, data: item };
        } catch (e) {
          if (!held || !e.reason) throw e;
          held.push({ kind, index, key, data: item, reason: e.reason });
        }
      });
    }
    // 앞의 보류 항목과 ID가 같은 정상 항목이 뒤에 있으면 그 정상 항목이 그 키를 씁니다.
    if (held) for (const entry of held) if (entry.key && own(rows, entry.key)) entry.key = null;
    return rows;
  }
  function checkHeld(list) {
    if (!Array.isArray(list) || list.length > 100000 || list.some(entry => !object(entry) || !KINDS.includes(entry.kind) ||
        !Number.isSafeInteger(entry.index) || entry.index < 0 || typeof entry.reason !== 'string' || entry.reason.length > 200 ||
        !own(entry, 'data') || (entry.key !== null && (typeof entry.key !== 'string' || entry.key.length > 2048 || !entry.key.startsWith(JSON.stringify([entry.kind]).slice(0, -1) + ',')))))
      throw new Error('Invalid held sync items');
  }
  // 보류 항목을 원래 자리에 다시 끼워 넣습니다. 가린 키의 이전 내용은 빼요.
  function withHeld(out, rows, held) {
    const hidden = new Set(held.map(entry => entry.key).filter(Boolean));
    for (const kind of KINDS) out[kind] = [];
    for (const [key, row] of Object.entries(rows)) if (!hidden.has(key)) out[row.kind].push(clone(row.data));
    for (const entry of [...held].sort((a, b) => a.index - b.index))
      out[entry.kind].splice(Math.min(entry.index, out[entry.kind].length), 0, clone(entry.data));
    return out;
  }
  function checkOperation(op) {
    if (!object(op) || !UUID.test(op.opId) || !revision(op.baseRevision)) throw new Error('Invalid sync operation');
    checkItem(op.kind, op.id, op.data);
  }
  function validateState(input, expected = {}) {
    if (!object(input) || input.schemaVersion !== 1 || !UUID.test(input.accountId) || !UUID.test(input.deviceId) ||
        !revision(input.cursor) || !object(input.base) || !object(input.local) || !object(input.pending) ||
        !Array.isArray(input.conflictIds) || input.conflictIds.some(id => !UUID.test(id))) throw new Error('Invalid saved sync journal');
    if ((expected.accountId && input.accountId !== expected.accountId) || (expected.deviceId && input.deviceId !== expected.deviceId))
      throw new Error('Sync journal belongs to another account or device');
    const state = clone(input);
    // 서버 저장 공간이 가득 차서 거절된 항목(보류)과 마지막으로 받은 서버 사용량
    if (state.quotaHeld !== undefined && (!Array.isArray(state.quotaHeld) || state.quotaHeld.length > 100000 ||
        state.quotaHeld.some(key => typeof key !== 'string' || key.length > 2048)))
      throw new Error('Invalid saved quota hold');
    if (state.quotaUsage !== undefined && !validUsage(state.quotaUsage)) throw new Error('Invalid saved quota usage');
    if (state.invalid !== undefined) {
      try { checkHeld(state.invalid); } catch { throw new Error('Invalid saved held items'); }
    }
    if (state.categoryImportChecked !== undefined && typeof state.categoryImportChecked !== 'boolean')
      throw new Error('Invalid initial category state');
    if (state.categoryImport) {
      const { phase, pristine, replay } = state.categoryImport;
      if (state.categoryImportChecked !== true || !['inspect', 'seed'].includes(phase) || !object(pristine) ||
          Object.entries(pristine).some(([id, opId]) => !factoryIds.has(id) || !UUID.test(opId)))
        throw new Error('Invalid initial category import');
      if (replay) {
        if (!Array.isArray(replay) || replay.length > 100 || new Set(replay.map(op => op.opId)).size !== replay.length)
          throw new Error('Invalid initial category retry');
        replay.forEach(checkOperation);
      }
    }
    for (const [key, row] of Object.entries(state.base)) {
      if (!object(row) || key !== keyOf(row.kind, row.id) || !revision(row.revision) || !row.revision) throw new Error('Invalid server baseline');
      checkItem(row.kind, row.id, row.data);
      if (oversized(row)) throw new Error('Oversized server baseline');
    }
    for (const [key, row] of Object.entries(state.local)) {
      if (!object(row) || key !== keyOf(row.kind, row.id) || row.data === null) throw new Error('Invalid local sync item');
      checkItem(row.kind, row.id, row.data);
    }
    for (const [key, op] of Object.entries(state.pending)) {
      checkOperation(op);
      if (key !== keyOf(op.kind, op.id)) throw new Error('Invalid pending sync item');
    }
    if (state.inFlight !== null) {
      const request = state.inFlight;
      const seeding = state.categoryImport?.phase === 'seed';
      if (!object(request) || request.deviceId !== (seeding ? SEED_DEVICE : state.deviceId) || !revision(request.cursor) || request.cursor > state.cursor ||
          !Number.isInteger(request.limit) || request.limit < 1 || request.limit > 500 || !Array.isArray(request.ops) || request.ops.length > 100)
        throw new Error('Invalid saved in-flight request');
      if ((seeding && !equal(request.ops, seedOperations())) ||
          (state.categoryImport?.phase === 'inspect' && request.ops.length)) throw new Error('Invalid initial category request');
      const seen = new Set();
      for (const op of request.ops) {
        checkOperation(op);
        if (seen.has(op.opId)) throw new Error('Duplicate in-flight operation');
        seen.add(op.opId);
      }
    }
    return state;
  }
  function initialCategories(state, importCategories = false) {
    if (state.categoryImportChecked) return;
    state.categoryImportChecked = true;
    const pristine = {};
    const previous = state.inFlight?.ops || [];
    for (const category of factoryCategories) {
      const key = keyOf('categories', category.id);
      const op = previous.find(op => op.kind === 'categories' && op.id === category.id) || state.pending[key];
      if (!op || op.baseRevision !== 0 || !op.data) continue;
      if (!state.cursor) importCategories = true;
      if (equal(op.data, category)) pristine[category.id] = op.opId;
    }
    // On upgrade, a partially sent import may already have a cursor while
    // unchanged defaults are still queued behind the user's other items.
    if (!importCategories && !Object.keys(pristine).length) return;
    const initial = { phase: 'inspect', pristine };
    if (state.inFlight) {
      // A pre-upgrade request may already have committed. Preserve the exact
      // IDs of real edits for replay. Its factory writes only need a read.
      initial.replay = previous.filter(op => {
        if (op.kind !== 'categories' || pristine[op.id] !== op.opId) return true;
        const key = keyOf(op.kind, op.id);
        if (!state.pending[key]) state.pending[key] = op;
        return false;
      });
      state.inFlight = null;
    }
    state.categoryImport = initial;
  }
  function createState({ accountId, deviceId, data, importCategories = false }) {
    if (!UUID.test(accountId) || !UUID.test(deviceId)) throw new Error('Account and device UUIDs are required');
    const state = { schemaVersion: 1, accountId, deviceId, cursor: 0, base: {}, local: {}, pending: {}, inFlight: null, conflictIds: [] };
    const staged = stage(state, data || {});
    initialCategories(staged, importCategories);
    return staged;
  }
  function stage(input, data) {
    const state = validateState(input), held = [], next = extract(data, held);
    // 보류한 항목은 서버 쪽 마지막 정상본을 그대로 둡니다. 바꾸거나 지우는 요청을 만들지 않아요.
    for (const entry of held) if (entry.key && own(state.local, entry.key)) next[entry.key] = state.local[entry.key];
    const flightKeys = new Set((state.inFlight?.ops || []).map(op => keyOf(op.kind, op.id)));
    if (state.categoryImport) for (const id of factoryIds) flightKeys.add(keyOf('categories', id));
    for (const op of state.categoryImport?.replay || []) flightKeys.add(keyOf(op.kind, op.id));
    for (const key of new Set([...Object.keys(state.local), ...Object.keys(next)])) {
      const before = own(state.local, key) ? state.local[key].data : null;
      const after = own(next, key) ? next[key].data : null;
      if (equal(before, after)) continue;
      const row = next[key] || state.local[key], base = state.base[key];
      if (!flightKeys.has(key) && equal(after, base?.data ?? null)) delete state.pending[key];
      else state.pending[key] = { opId: uuid(), kind: row.kind, id: row.id, baseRevision: state.pending[key]?.baseRevision ?? base?.revision ?? 0, data: after };
      // 보류한 항목의 내용이 바뀌면(줄였을 수 있으니) 한 번 다시 보내 봅니다.
      if (state.quotaHeld) state.quotaHeld = state.quotaHeld.filter(held => held !== key);
    }
    state.local = next;
    if (held.length) state.invalid = held; else delete state.invalid;
    return state;
  }
  function prepare(input, { limit = 100 } = {}) {
    const state = validateState(input);
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error('Invalid sync page limit');
    initialCategories(state);
    if (state.categoryImport && !state.inFlight) {
      const seeding = state.categoryImport.phase === 'seed';
      state.inFlight = { deviceId: seeding ? SEED_DEVICE : state.deviceId, cursor: state.cursor,
        ops: seeding ? seedOperations() : [], limit };
    }
    // A journal saved by an older version may hold NUL characters that the server always
    // rejects. Text is cleaned under the same receipt. An identifier containing one never
    // reached the server (each such request failed), so that operation is dropped.
    for (const [key, op] of Object.entries(state.pending)) {
      if (hasNul(op.id)) delete state.pending[key];
      else state.pending[key] = cleanOp(op);
    }
    if (state.inFlight) state.inFlight.ops = state.inFlight.ops.filter(op => !hasNul(op.id)).map(cleanOp);
    if (state.inFlight) {
      // Older clients counted compact JSON. Keep the same operation IDs for
      // eligible retries, even when one member could never fit the SQL limit.
      state.inFlight.ops = state.inFlight.ops.filter(op => {
        if (!oversized(op)) return true;
        const key = keyOf(op.kind, op.id);
        if (!state.pending[key]) state.pending[key] = op;
        return false;
      });
    }
    if (!state.inFlight) {
      const keys = [];
      let bytes = 512; // RPC field names, UUID, cursor and array punctuation.
      const quotaHeld = new Set(state.quotaHeld || []);
      for (const key of Object.keys(state.pending)) {
        const op = state.pending[key];
        if (oversized(op) || quotaHeld.has(key)) continue;
        const nextBytes = utf8Length(JSON.stringify(op)) + 1;
        if (keys.length >= 100 || bytes + nextBytes > 3 * 1024 * 1024) break;
        keys.push(key); bytes += nextBytes;
      }
      const ops = keys.map(key => state.pending[key]);
      for (const key of keys) delete state.pending[key];
      state.inFlight = { deviceId: state.deviceId, cursor: state.cursor, ops, limit };
    }
    return { state, request: clone(state.inFlight) };
  }
  function accept(input, response) {
    const state = validateState(input), request = state.inFlight;
    if (!request) throw new Error('No prepared sync request');
    if (!object(response) || !Array.isArray(response.acks) || !Array.isArray(response.changes) ||
        !revision(response.cursor) || response.cursor < state.cursor || typeof response.hasMore !== 'boolean' ||
        response.changes.length > request.limit || response.acks.length !== request.ops.length) throw new Error('Invalid sync response');
    const byId = new Map(request.ops.map(op => [op.opId, op]));
    const acknowledged = new Set();
    if (response.usage !== undefined && !validUsage(response.usage)) throw new Error('Invalid sync usage');
    const held = new Set(state.quotaHeld || []);
    for (const ack of response.acks) {
      const op = byId.get(ack?.opId);
      if (!op || acknowledged.has(ack.opId) || ack.kind !== op.kind || ack.id !== op.id) throw new Error('Invalid operation acknowledgement');
      if (ack.rejected !== undefined) {
        // 서버 저장 공간이 가득 차 적용되지 않은 변경: 이 PC에 보관하고, 공간이 생기거나 내용이 바뀌면 다시 보냅니다.
        if (ack.rejected !== 'quota' || ack.revision !== null || ack.conflictId != null) throw new Error('Invalid operation acknowledgement');
        acknowledged.add(ack.opId);
        const key = keyOf(op.kind, op.id);
        // 응답을 기다리는 동안 더 새로운 변경(예: 삭제)이 생겼으면 보류하지 않고 그 변경을 보냅니다.
        if (!state.pending[key]) { state.pending[key] = op; held.add(key); }
        continue;
      }
      if (!revision(ack.revision) || !ack.revision || (ack.conflictId != null && !UUID.test(ack.conflictId)))
        throw new Error('Invalid operation acknowledgement');
      acknowledged.add(ack.opId);
      const key = keyOf(op.kind, op.id);
      if (!state.base[key] || state.base[key].revision < ack.revision)
        state.base[key] = { kind: op.kind, id: op.id, revision: ack.revision, data: op.data };
      // A newer local edit was made on top of this operation. It may use our own
      // acknowledgement as a baseline, but never a concurrently received edit.
      if (state.pending[key]) state.pending[key].baseRevision = ack.revision;
      if (ack.conflictId && !state.conflictIds.includes(ack.conflictId)) state.conflictIds.push(ack.conflictId);
    }
    let previous = request.cursor;
    for (const row of response.changes) {
      if (!object(row) || !revision(row.revision) || row.revision <= previous || row.revision > response.cursor) throw new Error('Invalid ordered server change');
      checkItem(row.kind, row.id, row.data);
      if (oversized(row)) throw new Error('Oversized server change');
      previous = row.revision;
      const key = keyOf(row.kind, row.id);
      if (!state.base[key] || state.base[key].revision < row.revision) state.base[key] = clone(row);
    }
    if (response.cursor !== previous || (response.hasMore && !response.changes.length)) throw new Error('Sync cursor does not match its change page');
    const initial = state.categoryImport;
    let replayRequest = null;
    if (initial && (initial.phase !== 'inspect' || !response.hasMore)) {
      if (initial.phase === 'inspect' && response.cursor === 0) {
        initial.phase = 'seed';
        // An empty account has no previous commits to replay. Rebase actual
        // user choices (including previously removed defaults) on the shared
        // seed receipts so concurrent first connections cannot resurrect them.
        for (const op of initial.replay || []) {
          const key = keyOf(op.kind, op.id);
          if (!state.pending[key]) state.pending[key] = op;
        }
        delete initial.replay;
        for (const id of factoryIds) {
          const key = keyOf('categories', id);
          if (!state.local[key] && !state.pending[key])
            state.pending[key] = { opId: uuid(), kind: 'categories', id, baseRevision: 0, data: null };
        }
      } else {
        // On a populated account even an absent default is significant. Drop
        // untouched factory inputs. Genuine edits during the read have new IDs.
        for (const [id, opId] of Object.entries(initial.pristine)) {
          const key = keyOf('categories', id);
          if (state.pending[key]?.opId !== opId) continue;
          delete state.pending[key];
          delete state.local[key];
        }
        if (initial.replay?.length)
          replayRequest = { deviceId: state.deviceId, cursor: response.cursor, ops: initial.replay, limit: request.limit };
        delete state.categoryImport;
      }
    }
    const replayKeys = new Set((initial?.replay || []).map(op => keyOf(op.kind, op.id)));
    for (const [key, base] of Object.entries(state.base)) {
      if (replayKeys.has(key)) continue;
      if (state.pending[key]) {
        if (equal(state.pending[key].data, base.data)) delete state.pending[key];
        else continue;
      }
      if (base.data === null) delete state.local[key];
      else state.local[key] = { kind: base.kind, id: base.id, data: clone(base.data) };
    }
    // 사용량이 줄었거나 한도가 늘었으면(다른 기기에서 지웠거나 운영자가 늘림) 보류한 항목을 다시 보냅니다.
    if (response.usage !== undefined) {
      const before = state.quotaUsage, now = response.usage;
      const roomed = !!before && (now.items < before.items || now.bytes < before.bytes || now.rows < before.rows ||
        now.maxItems > before.maxItems || now.maxBytes > before.maxBytes || now.maxRows > before.maxRows);
      if (roomed) held.clear();
      state.quotaUsage = Object.fromEntries(USAGE_FIELDS.map(field => [field, now[field]]));
    }
    for (const key of held) if (!state.pending[key]) held.delete(key);
    if (held.size) state.quotaHeld = [...held]; else delete state.quotaHeld;
    state.cursor = response.cursor;
    state.inFlight = replayRequest;
    return state;
  }
  function materialize(input, localData = {}) {
    const state = validateState(input);
    return withHeld(clone(localData), state.local, state.invalid || []);
  }
  // 이 PC에만 보류 중인 항목과 그 이유(설정 화면 표시용)
  function heldItems(input) {
    const state = validateState(input);
    return (state.invalid || []).map(({ kind, data, reason }) => ({
      kind, label: String((object(data) && (data.title || data.name || data.date)) || '이름 없음').slice(0, 64), reason,
    }));
  }
  function pendingCount(input) {
    const state = validateState(input);
    return Object.keys(state.pending).length + (state.inFlight?.ops.length || 0);
  }
  function pendingSummary(state) {
    const flight = state.categoryImport?.phase === 'seed' ? [] : state.inFlight?.ops || [];
    const ops = [...Object.values(state.pending), ...flight, ...(state.categoryImport?.replay || [])];
    const held = ops.filter(oversized);
    const quotaKeys = new Set(state.quotaHeld || []);
    const quotaHeld = Object.entries(state.pending).filter(([key, op]) => quotaKeys.has(key) && !oversized(op)).length;
    return {
      total: ops.length, sendable: ops.length - held.length - quotaHeld,
      oversizedItems: held.map(({ kind, data }) => ({
        kind, label: String(data.title || data.name || data.date || '이름 없음').slice(0, 64),
      })),
      quotaHeld,
    };
  }
  function mergeVisible(baseData, remoteData, localData) {
    const localHeld = [];
    const base = extract(baseData, []), remote = extract(remoteData, []), local = extract(localData, localHeld);
    const merged = { ...remote }, missing = Symbol('missing');
    function mergeValue(before, received, current) {
      if (equal(current, before)) return received;
      if (equal(received, before) || equal(received, current)) return current;
      if (object(before) && object(received) && object(current)) {
        const out = Object.create(null);
        for (const key of new Set([...Object.keys(before), ...Object.keys(received), ...Object.keys(current)])) {
          const value = mergeValue(own(before, key) ? before[key] : missing, own(received, key) ? received[key] : missing, own(current, key) ? current[key] : missing);
          if (value !== missing) out[key] = value;
        }
        return out;
      }
      return current;
    }
    for (const key of new Set([...Object.keys(base), ...Object.keys(local)])) {
      const before = base[key]?.data ?? null, current = local[key]?.data ?? null;
      if (equal(before, current)) continue;
      if (current === null) delete merged[key];
      else {
        const row = local[key];
        merged[key] = { kind: row.kind, id: row.id, data: mergeValue(before, remote[key]?.data ?? null, current) };
      }
    }
    // 이 PC에 보류 중인 항목은 지금 화면의 내용을 그대로 둡니다.
    for (const entry of localHeld) if (entry.key) delete merged[entry.key];
    return withHeld(clone(localData), merged, localHeld.map(entry => ({ ...entry, key: null })));
  }
  return Object.freeze({ KINDS, defaultCategories, createState, validateState, stage, prepare, accept, materialize, pendingCount, pendingSummary, heldItems, mergeVisible });
});
