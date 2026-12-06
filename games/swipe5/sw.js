// 오프라인 실행용 서비스 워커
// 이 폴더(/-/games/swipe5/) 안의 요청만 다루고, 홈페이지 다른 곳에는 영향을 주지 않습니다.
// 아래 두 줄은 배포 빌드(scripts/build-games.cjs)가 채웁니다.
//   VERSION: 파일 내용으로 만든 이름 → 파일이 바뀌면 새 캐시를 만들고 옛 캐시는 지웁니다.
//   FILES: 미리 받아 둘 파일 목록
// 개발 중(VERSION이 'dev')에는 캐시를 쓰지 않아 고친 내용이 바로 보입니다.
const VERSION = 'dev';
const FILES = [];
const CACHE = `swipe5-${VERSION}`;

self.addEventListener('install', (event) => {
  if (VERSION === 'dev') {
    self.skipWaiting();
    return;
  }
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('swipe5-') && key !== CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (VERSION === 'dev' || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // 캐시에 있으면 바로, 없으면 네트워크(주소 뒤 ?game= 같은 값은 무시하고 찾기)
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(request, { ignoreSearch: true }))
      .then((hit) => hit ?? fetch(request))
  );
});
