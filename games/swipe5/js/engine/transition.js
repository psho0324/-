// 전환: 쇼츠처럼 아래에서 위로 카드를 넘기고, 지시 단어·힌트와 성공/실패를 보여 줍니다.
// 움직임은 CSS가 그리고 기다리는 시간은 타이머로 셉니다(테스트에서 가짜 시계로 빨리 감기 가능).

import { defaultScheduler } from './context.js';

/** [data-screen] 화면 중 하나만 보여 줍니다. */
export function showScreen(root, name) {
  for (const screen of root.querySelectorAll('[data-screen]')) {
    const active = screen.dataset.screen === name;
    screen.hidden = !active;
    screen.classList.toggle('is-active', active);
  }
}

/**
 * @param {object} o
 * @param {HTMLElement} o.feed 카드가 쌓이는 상자
 * @param {object} [o.scheduler]
 */
export function createFeed({ feed, scheduler = defaultScheduler() }) {
  const doc = feed.ownerDocument;
  const waits = new Set();
  let current = null;

  function wait(ms) {
    return new Promise((resolve) => {
      const entry = { resolve };
      entry.id = scheduler.setTimeout(() => {
        waits.delete(entry);
        resolve();
      }, ms);
      waits.add(entry);
    });
  }

  /** 기다리는 중인 전환을 모두 바로 끝냅니다(그만두기). */
  function cancel() {
    for (const entry of waits) {
      scheduler.clearTimeout(entry.id);
      entry.resolve();
    }
    waits.clear();
  }

  function make(tag, className, parent, text) {
    const node = doc.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  }

  /**
   * 다음 카드를 화면 아래에 만들어 둡니다. 지시 단어·힌트는 처음부터 보입니다.
   * badge: 지시 단어 위 알림(글 하나 또는 여러 줄 배열, 예: ['빨라진다! 속도 8', '부어! 졸업'])
   */
  function mountCard(game, { badge = '' } = {}) {
    const card = doc.createElement('section');
    card.className = 'card is-below';
    card.dataset.game = game.id;
    card.dataset.type = game.type;
    const stage = make('div', 'card__stage', card);
    const cue = make('div', 'card__cue', card);
    for (const line of [badge].flat().filter(Boolean)) make('p', 'cue__badge', cue, line);
    make('p', 'cue__word', cue, game.word);
    if (game.hint) make('p', 'cue__hint', cue, game.hint);
    const result = make('div', 'card__result', card);
    result.hidden = true;
    make('p', 'result__title', result);
    make('p', 'result__detail', result);
    feed.append(card);
    return { card, stage };
  }

  /** 새 카드를 아래에서 위로 올리고, 이전 카드는 위로 밀어 없앱니다. */
  async function slideIn(card, ms) {
    const previous = current;
    current = card;
    feed.style.setProperty('--slide', `${ms}ms`);
    void card.offsetWidth; // 아래 위치에서 출발하도록 한 번 그리게 합니다
    card.classList.remove('is-below');
    card.classList.add('is-current');
    if (previous) {
      previous.classList.remove('is-current');
      previous.classList.add('is-above');
    }
    await wait(ms);
    previous?.remove();
  }

  /** 지시 단어를 ms 동안 보여 준 뒤 걷어 냅니다. */
  async function cue(card, ms) {
    await wait(ms);
    card.classList.add('is-go');
  }

  /** 성공/실패 표시(흔들림은 CSS). */
  async function result(card, verdict, ms) {
    card.classList.add('is-go', verdict.result === 'win' ? 'is-win' : 'is-lose');
    const box = card.querySelector('.card__result');
    box.querySelector('.result__title').textContent = verdict.result === 'win' ? '성공!' : '실패!';
    box.querySelector('.result__detail').textContent = verdict.detail ?? '';
    box.hidden = false;
    await wait(ms);
  }

  function clear() {
    cancel();
    feed.replaceChildren();
    current = null;
  }

  return { mountCard, slideIn, cue, result, clear, cancel, wait };
}
