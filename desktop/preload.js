const { contextBridge, ipcRenderer } = require('electron');

// 버전은 저장 데이터가 아니라 실행 중인 앱에서 읽습니다.
contextBridge.exposeInMainWorld('plannerApp', {
  getVersion: () => ipcRenderer.invoke('app:version'),
  getBuildInfo: () => ipcRenderer.invoke('app:build-info'),
  updates: {
    getState: () => ipcRenderer.invoke('updates:state'),
    check: () => ipcRenderer.invoke('updates:check'),
    install: () => ipcRenderer.invoke('updates:install'),
    onState: (cb) => {
      const listener = (_event, state) => cb(state);
      ipcRenderer.on('updates:state', listener);
      return () => ipcRenderer.removeListener('updates:state', listener);
    },
  },
});

// 문제 보고: 개인 정보를 뺀 진단 파일을 저장하고, 화면 오류를 최근 오류 기록에 남깁니다.
contextBridge.exposeInMainWorld('plannerDiagnostics', {
  saveReport: () => ipcRenderer.invoke('diagnostics:report'),
  reportError: (source, message) => ipcRenderer.send('diagnostics:renderer-error', { source: String(source || 'screen'), message: String(message || '') }),
});

// Credentials and network requests stay in the native main process.
contextBridge.exposeInMainWorld('plannerAccount', {
  getState: () => ipcRenderer.invoke('account:state'),
  signInGoogle: () => ipcRenderer.invoke('account:google'),
  cancelSignIn: () => ipcRenderer.invoke('account:cancel'),
  sendEmailCode: email => ipcRenderer.invoke('account:email-send', email),
  verifyEmailCode: value => ipcRenderer.invoke('account:email-verify', value),
  connect: value => ipcRenderer.invoke('account:connect', value),
  syncNow: () => ipcRenderer.invoke('account:sync'),
  signOut: () => ipcRenderer.invoke('account:sign-out'),
  resolveRecovery: value => ipcRenderer.invoke('account:recovery', value),
  exportConflicts: () => ipcRenderer.invoke('account:export-conflicts'),
  onState: cb => {
    const listener = (_event, value) => cb(value);
    ipcRenderer.on('account:state', listener);
    return () => ipcRenderer.removeListener('account:state', listener);
  },
});

contextBridge.exposeInMainWorld('storage', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (data) => ipcRenderer.invoke('data:save', data),

  // 저장 위치 (동기화 폴더)
  info: () => ipcRenderer.invoke('storage:info'),
  openFolder: () => ipcRenderer.invoke('storage:openFolder'),
  chooseFolder: () => ipcRenderer.invoke('storage:chooseFolder'),
  resetFolder: () => ipcRenderer.invoke('storage:resetFolder'),

  // 자동 백업
  listBackups: () => ipcRenderer.invoke('backups:list'),
  backupNow: () => ipcRenderer.invoke('backups:now'),
  restoreBackup: (name) => ipcRenderer.invoke('backups:restore', name),
  openBackupFolder: () => ipcRenderer.invoke('backups:openFolder'),

  // 다른 PC에서 데이터가 바뀌었을 때 호출됨
  onExternalChange: (cb) => ipcRenderer.on('data:external', (_e, d) => cb(d)),
  // 저장 직전에 다른 PC가 바꾼 파일을 덮어쓰기 전에 백업했을 때 호출됨 ({ name: 백업 이름 })
  onSaveBackup: (cb) => ipcRenderer.on('data:save-backup', (_e, d) => cb(d)),
  onSyncedChange: cb => {
    const listener = (_event, value) => cb(value);
    ipcRenderer.on('data:sync', listener);
    return () => ipcRenderer.removeListener('data:sync', listener);
  },

  // 종료·창 닫기 직전에 main이 "저장 끝났어?"라고 물으면, cb()가 끝날 때까지 기다렸다가 true/false(저장 성공 여부)로 답해요.
  onFlushRequest: (cb) => ipcRenderer.on('app:flush-request', async (_e, id) => {
    let ok = false;
    try { ok = (await cb()) === true; } catch { ok = false; }
    ipcRenderer.send('app:flush-done', id, ok);
  }),
});
