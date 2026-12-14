/** 建立元素。文字一律以 textNode 插入，避免 HTML 注入。 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style') el.style.cssText = value;
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const child of [children].flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** 只用於本專案內建的靜態 SVG 字串 */
export function svg(markup, className = '') {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  const el = t.content.firstChild;
  if (className) el.setAttribute('class', className);
  return el;
}

/** 生命週期：集中登記事件與計時器，dispose() 一次釋放 */
export function createScope() {
  const cleanups = new Set();
  const add = (fn) => {
    cleanups.add(fn);
    return fn;
  };
  const cancellable = (stop) => {
    add(stop);
    return () => {
      stop();
      cleanups.delete(stop);
    };
  };
  return {
    add,
    on(target, type, fn, options) {
      target.addEventListener(type, fn, options);
      add(() => target.removeEventListener(type, fn, options));
    },
    timeout(fn, ms) {
      const id = setTimeout(fn, ms);
      return cancellable(() => clearTimeout(id));
    },
    interval(fn, ms) {
      const id = setInterval(fn, ms);
      return cancellable(() => clearInterval(id));
    },
    dispose() {
      [...cleanups].reverse().forEach((fn) => fn());
      cleanups.clear();
    },
  };
}
