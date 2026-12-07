// Node 테스트용 아주 작은 가짜 DOM
// 진짜 브라우저 없이 엔진·미니게임 코드를 돌려 보고, 이벤트 리스너가 남았는지 셀 수 있습니다.

class FakeClassList {
  constructor(element) {
    this.element = element;
  }
  #names() {
    return new Set(this.element.className.split(/\s+/).filter(Boolean));
  }
  #save(set) {
    this.element.className = [...set].join(' ');
  }
  add(...names) {
    const set = this.#names();
    names.forEach((n) => set.add(n));
    this.#save(set);
  }
  remove(...names) {
    const set = this.#names();
    names.forEach((n) => set.delete(n));
    this.#save(set);
  }
  toggle(name, force) {
    const set = this.#names();
    const on = force ?? !set.has(name);
    if (on) set.add(name);
    else set.delete(name);
    this.#save(set);
    return on;
  }
  contains(name) {
    return this.#names().has(name);
  }
}

function createStyle() {
  const style = {};
  Object.defineProperties(style, {
    setProperty: { value: (key, value) => (style[key] = String(value)) },
    getPropertyValue: { value: (key) => style[key] ?? '' },
    removeProperty: { value: (key) => delete style[key] }
  });
  return style;
}

/**
 * 캔버스 붓: 그리기 함수는 실제로 그리지 않고 부른 횟수만 셉니다.
 * 칠하기(fill·stroke)는 그때의 색·투명도와 그 길에 있던 원(arc)을 painted에 남깁니다.
 * clearRect를 부르면 painted를 비우므로, painted는 마지막 장면에 칠한 것들입니다.
 */
function createFakeCanvasContext() {
  const calls = { count: 0 };
  const painted = [];
  const target = { calls, painted };
  let arcs = [];
  const paint = (op, style) =>
    painted.push({ op, style, alpha: target.globalAlpha ?? 1, arcs: [...arcs] });
  const record = {
    beginPath: () => (arcs = []),
    arc: (x, y, r) => arcs.push({ x, y, r }),
    clearRect: () => (painted.length = 0),
    fill: () => paint('fill', target.fillStyle),
    stroke: () => paint('stroke', target.strokeStyle)
  };
  return new Proxy(target, {
    get(t, key) {
      if (key in t) return t[key];
      return (...args) => {
        calls.count += 1;
        if (Object.hasOwn(record, key)) record[key](...args);
      };
    },
    set(t, key, value) {
      t[key] = value;
      return true;
    }
  });
}

export class FakeElement {
  constructor(tagName, ownerDocument, namespaceURI = null) {
    this.tagName = tagName.toUpperCase();
    this.namespaceURI = namespaceURI;
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.children = [];
    this.className = '';
    this.classList = new FakeClassList(this);
    this.textContent = '';
    this.hidden = false;
    this.disabled = false;
    this.style = createStyle();
    this.dataset = {};
    this.attributes = new Map();
    this.listeners = new Map(); // type → Set(handler)
    this.offsetWidth = 0;
    this.rect = null; // 테스트에서 크기를 정할 수 있게
  }

  append(...nodes) {
    for (const node of nodes) {
      node.remove?.();
      node.parentNode = this;
      this.children.push(node);
    }
  }

  prepend(...nodes) {
    for (const node of nodes.reverse()) {
      node.remove?.();
      node.parentNode = this;
      this.children.unshift(node);
    }
  }

  remove() {
    if (!this.parentNode) return;
    this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
    this.parentNode = null;
  }

  replaceChildren(...nodes) {
    for (const child of [...this.children]) child.remove();
    this.append(...nodes);
  }

  contains(node) {
    for (let n = node; n; n = n.parentNode) if (n === this) return true;
    return false;
  }

  closest(selector) {
    for (let n = this; n && n.tagName !== '#DOCUMENT'; n = n.parentNode)
      if (n.matches(selector)) return n;
    return null;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === 'class') this.className = String(value);
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
  }

  removeEventListener(type, handler) {
    this.listeners.get(type)?.delete(handler);
  }

  setPointerCapture() {}

  getContext() {
    this.context ??= createFakeCanvasContext();
    return this.context;
  }

  /** 테스트용: 이벤트 보내기 */
  dispatch(type, event = {}) {
    const full = { type, target: this, preventDefault() {}, ...event };
    for (const handler of [...(this.listeners.get(type) ?? [])]) handler(full);
    return full;
  }

  /** 테스트용: 남아 있는 리스너 수 */
  listenerCount() {
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }

  /** 자신과 모든 자손 */
  *walk() {
    yield this;
    for (const child of this.children) yield* child.walk();
  }

  /** 아주 단순한 선택자만 지원: 'tag', '.class', '[attr]', '[attr="value"]', 'tag[attr="value"]' */
  matches(selector) {
    const attr = selector.match(/^(\w+)?\[([\w-]+)(?:="([^"]*)")?\]$/);
    if (attr) {
      const [, tag, name, value] = attr;
      if (tag && this.tagName !== tag.toUpperCase()) return false;
      if (name.startsWith('data-')) {
        const key = name.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase());
        const has = Object.hasOwn(this.dataset, key) || this.getAttribute(name) !== null;
        const got = this.dataset[key] ?? this.getAttribute(name);
        return value === undefined ? has : got === value;
      }
      return value === undefined
        ? this.getAttribute(name) !== null
        : this.getAttribute(name) === value;
    }
    if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
    return this.tagName === selector.toUpperCase();
  }

  querySelectorAll(selector) {
    return [...this.walk()].slice(1).filter((el) => el.matches(selector));
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  getBoundingClientRect() {
    const r = this.rect ?? this.ownerDocument?.stageRect ?? { width: 360, height: 600 };
    return { left: 0, top: 0, right: r.width, bottom: r.height, width: r.width, height: r.height };
  }

  focus() {}

  /** 테스트용: 자손 전체 글자 */
  allText() {
    return [...this.walk()].map((el) => el.textContent).join(' ');
  }
}

/** 가짜 document. 자신도 이벤트를 받을 수 있습니다(키보드 입력 검사용). */
export function createFakeDocument({ cssVars = {} } = {}) {
  const doc = new FakeElement('#document', null);
  doc.ownerDocument = doc;
  doc.createElement = (tag) => new FakeElement(tag, doc);
  doc.createElementNS = (ns, tag) => new FakeElement(tag, doc, ns);
  doc.head = doc.createElement('head');
  doc.body = doc.createElement('body');
  doc.append(doc.head, doc.body);
  doc.stageRect = { width: 360, height: 600 };
  doc.defaultView = {
    devicePixelRatio: 2,
    getComputedStyle: () => ({ getPropertyValue: (name) => cssVars[name] ?? '' })
  };
  return doc;
}

/** 문서 전체(document 포함)에 남아 있는 이벤트 리스너 수 */
export function countAllListeners(doc) {
  let total = 0;
  for (const el of doc.walk()) total += el.listenerCount();
  return total;
}

/** 포인터 이벤트 모양 만들기 */
export function pointer(x, y, pointerId = 1) {
  return { clientX: x, clientY: y, pointerId, getCoalescedEvents: () => [] };
}
