// 문제 보고: 최근 오류 기록과 보고서 작성. Electron 없이 Node만으로 동작합니다(test/diagnostics.test.js).
// 보고서와 오류 기록에는 일정·할 일·목표의 제목과 메모, 이메일, 토큰·키, 파일 경로의 사용자 이름을 넣지 않습니다.
const fs = require('node:fs');
const path = require('node:path');

const MAX_ERRORS = 50;
const MAX_MESSAGE = 500;

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const text = (value) => (typeof value === 'string' ? value : '');

// 현재 자료에서 오류 문구에 섞여 들어갈 수 있는 개인 내용(제목·메모·이름)을 모읍니다.
function dataSecrets(data) {
  const out = [];
  if (!data || typeof data !== 'object') return out;
  for (const kind of ['events', 'todos', 'projects']) {
    for (const item of Array.isArray(data[kind]) ? data[kind] : []) {
      if (!item || typeof item !== 'object') continue;
      out.push(text(item.title), text(item.memo));
      for (const line of text(item.memo).split(/\r?\n/)) out.push(line);
    }
  }
  for (const category of Array.isArray(data.categories) ? data.categories : []) out.push(text(category && category.name));
  return out.map((value) => value.trim()).filter((value) => value.length >= 2);
}

function redact(input, { userNames = [], secrets = [] } = {}) {
  let out = String(input == null ? '' : input);
  // 1) 자료 내용: 긴 것부터 바꿔야 일부만 남지 않습니다.
  for (const secret of [...new Set(secrets)].filter((s) => typeof s === 'string' && s.trim().length >= 2).sort((a, b) => b.length - a.length))
    out = out.split(secret).join('[내용]');
  out = out
    // 2) 이메일
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[이메일]')
    // 3) 토큰·키
    .replace(/\bBearer\s+[^\s"',;]+/gi, 'Bearer [토큰]')
    .replace(/\beyJ[\w-]{4,}\.[\w-]{4,}\.[\w-]{4,}/g, '[토큰]')
    .replace(/\bsb_(?:publishable|secret)_[\w-]+/gi, '[키]')
    .replace(/\b((?:access|refresh|id|provider)_token|token|code|api_?key|apikey|key|password|secret|authorization)(["']?\s*[:=]\s*["']?)[^\s"'&,;}]+/gi, '$1$2[토큰]')
    // 4) 경로 속 사용자 이름
    .replace(/([A-Za-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+)[^\\/:*?"<>|\r\n]+/gi, '$1[사용자]')
    .replace(/(\/(?:home|Users)\/)[^/\s"'):]+/g, '$1[사용자]')
    // 5) 계정 ID 같은 긴 식별 값
    .replace(/[A-Za-z0-9_-]{32,}/g, '[긴 값]');
  for (const name of userNames.filter((n) => typeof n === 'string' && n.trim().length >= 2))
    out = out.replace(new RegExp(escapeRe(name.trim()), 'gi'), '[사용자]');
  return out;
}

function validEntry(entry) {
  return !!entry && typeof entry === 'object' && typeof entry.at === 'string' && typeof entry.source === 'string' && typeof entry.message === 'string';
}

// 최근 오류를 max개까지 파일에 보관합니다. 기록 실패는 앱 동작을 막지 않습니다.
function createErrorLog({ file, max = MAX_ERRORS, now = () => new Date(), redactor = (value) => redact(value) } = {}) {
  let entries = [];
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(saved && saved.errors)) entries = saved.errors.filter(validEntry).slice(-max);
  } catch { /* 처음 실행이거나 손상된 기록은 빈 목록으로 시작합니다. */ }

  function persist() {
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify({ version: 1, errors: entries }), 'utf8');
      fs.renameSync(file + '.tmp', file);
    } catch { /* 진단 기록 실패는 무시합니다. */ }
  }

  function record(source, error) {
    try {
      const raw = error && typeof error === 'object' && 'message' in error ? error.message : error;
      const message = redactor(String(raw == null || raw === '' ? '알 수 없는 오류' : raw)).slice(0, MAX_MESSAGE);
      const code = error && typeof error.code === 'string' && /^[A-Z0-9_]{1,64}$/i.test(error.code) ? error.code : null;
      const src = redactor(String(source || 'app')).slice(0, 64);
      const at = now().toISOString();
      const last = entries[entries.length - 1];
      if (last && last.source === src && last.code === code && last.message === message) {
        last.count = (last.count || 1) + 1;
        last.lastAt = at;
      } else entries.push({ at, source: src, code, message, count: 1 });
      entries = entries.slice(-max);
      persist();
    } catch { /* 진단 기록 실패는 무시합니다. */ }
  }

  return { record, list: () => entries.map((entry) => ({ ...entry })) };
}

const SYNC_STATUS = {
  synced: '동기화됨', waiting: '보낼 변경 있음', retry: '다시 시도 중', partial: '일부 보류',
  disconnected: '연결 안 함', unconfigured: '서버 설정 없음', 'login-required': '다시 로그인 필요',
  'account-mismatch': '다른 계정으로 로그인됨', 'backend-mismatch': '서버 설정이 바뀜', 'quota-exceeded': '서버 저장 공간 가득 참',
};

function windowsName(platform, systemVersion, arch) {
  const label = platform === 'win32' ? 'Windows' : platform === 'darwin' ? 'macOS' : platform || '알 수 없음';
  return `${label} ${systemVersion || ''}`.trim() + (arch ? ` (${arch})` : '');
}

// 보고서는 허용한 항목만 골라 씁니다. 자료·계정 정보는 개수와 상태 코드만 남깁니다.
function buildReport(input, options = {}) {
  const clean = (value) => redact(value, options);
  const sync = input.sync || {};
  const storage = input.storage || {};
  const lines = [];
  lines.push('내 플래너 문제 보고');
  lines.push(`만든 시각: ${(input.generatedAt || new Date()).toISOString()}`);
  lines.push(`앱 버전: ${clean(input.appVersion || '알 수 없음')}`);
  lines.push(`Windows 버전: ${clean(windowsName(input.platform, input.systemVersion, input.arch))}`);
  lines.push(`저장 방식: ${storage.custom ? '동기화 폴더(직접 고른 폴더)' : '기본 폴더'}${sync.connected ? ' + 계정 동기화' : ''}`);
  if (storage.problem) lines.push(`저장 위치 문제: ${clean(storage.problem)}`);
  lines.push('');
  if (!sync.connected) {
    lines.push(`계정 동기화: 사용 안 함${sync.configured === false ? ' (서버 설정 없음)' : ''}`);
  } else {
    const oversized = Array.isArray(sync.oversizedItems) ? sync.oversizedItems.length : 0;
    lines.push(`계정 동기화: 사용 중 · 상태 ${clean(sync.status || '알 수 없음')}(${SYNC_STATUS[sync.status] || '기타'})`);
    lines.push(`  대기 ${Number(sync.pending) || 0} · 충돌 ${Number(sync.conflictCount) || 0} · 보류 ${oversized} · 서버 공간 부족 ${Number(sync.quotaHeld) || 0}${sync.catchingUp ? ' · 받는 중' : ''}`);
    lines.push(`  마지막 동기화: ${sync.lastSyncAt ? clean(sync.lastSyncAt) : '없음'}`);
    if (sync.recoveryRequired) lines.push('  계정 전환 복구 필요');
    if (sync.error) lines.push(`  오류: ${clean(sync.error.code || '')} ${clean(sync.error.message || '')}`.trimEnd());
  }
  if (input.update) {
    const update = input.update;
    lines.push(`업데이트 상태: ${clean(update.status || '알 수 없음')}${update.issue ? ` (${clean(update.issue)})` : ''}`);
  }
  lines.push('');
  const errors = Array.isArray(input.errors) ? input.errors : [];
  if (!errors.length) lines.push('최근 오류: 없음');
  else {
    lines.push(`최근 오류: ${errors.length}건 (오래된 것부터)`);
    for (const entry of errors) {
      const repeat = entry.count > 1 ? ` · ${entry.count}회${entry.lastAt ? `, 마지막 ${clean(entry.lastAt)}` : ''}` : '';
      lines.push(`- ${clean(entry.at)} [${clean(entry.source)}]${entry.code ? ` ${clean(entry.code)}` : ''} ${clean(entry.message)}${repeat}`);
    }
  }
  lines.push('');
  lines.push('이 파일에는 일정·할 일·목표의 제목과 메모, 이메일, 로그인 토큰, 파일 경로의 사용자 이름을 넣지 않았어요.');
  return lines.join('\n') + '\n';
}

module.exports = { redact, dataSecrets, createErrorLog, buildReport, MAX_ERRORS };
