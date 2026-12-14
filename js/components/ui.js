import { h, append } from './dom.js';
import { icon } from './icons.js';

export function button(label, { variant = 'secondary', iconName, onClick, class: extra = '', ...props } = {}) {
  return h('button', { type: 'button', class: `btn btn-${variant} ${extra}`.trim(), onClick, ...props },
    iconName && icon(iconName), label && h('span', {}, label));
}

export function iconButton(iconName, label, onClick, props = {}) {
  return h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': label, title: label, onClick, ...props }, icon(iconName));
}

export function segmented(label, options, value, onChange) {
  const group = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label });
  const select = (current, focus) => {
    group.replaceChildren(...options.map(([key, text]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(key === current), class: key === current ? 'active' : '',
      dataset: { value: String(key) },
      onClick: () => { select(key, true); onChange(key); },
    }, text)));
    if (focus) group.querySelector('.active')?.focus({ preventScroll: true });
  };
  select(value);
  return group;
}

export function toggle(label, checked, onChange) {
  const input = h('input', { type: 'checkbox', role: 'switch', onChange: (e) => onChange(e.target.checked) });
  input.checked = checked;
  return h('label', { class: 'toggle-row' }, h('span', {}, label), input);
}

export function slider(label, { min, max, step, value, format = (v) => v }, onChange) {
  const out = h('output', {}, format(value));
  const input = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label });
  input.value = value;
  input.addEventListener('input', () => { out.textContent = format(Number(input.value)); });
  input.addEventListener('change', () => onChange(Number(input.value)));
  return h('label', { class: 'slider-row' }, h('span', {}, label), input, out);
}

export const field = (label, control) => h('div', { class: 'field' }, h('span', { class: 'field-label' }, label), control);

let toastBox = null;
export function toast(message, { action, onAction, duration = 2800 } = {}) {
  if (!toastBox?.isConnected) {
    toastBox = document.body.appendChild(h('div', { class: 'toast-box', role: 'status', 'aria-live': 'polite' }));
  }
  const el = h('div', { class: 'toast' }, h('span', {}, message));
  if (action) el.append(button(action, { variant: 'primary', onClick: () => { el.remove(); onAction(); } }));
  toastBox.append(el);
  while (toastBox.children.length > 3) toastBox.firstChild.remove();
  if (!action) setTimeout(() => el.remove(), duration);
}

const open = [];
let modalSeq = 0;

/** 對話框：限制焦點、Esc 關閉、關閉後還原焦點。手機上顯示為底部面板。 */
export function modal({ title, body, actions = [], dismissible = true, onClose, className = '', focusPrimary = true }) {
  const previous = document.activeElement;
  const titleId = `modal-title-${++modalSeq}`;
  const dialog = h('div', { class: `modal ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' });
  const backdrop = h('div', { class: 'backdrop' }, dialog);
  let closed = false;
  let api;

  const close = (reason) => {
    if (closed) return;
    closed = true;
    removeEventListener('keydown', onKey, true);
    backdrop.remove();
    open.splice(open.indexOf(api), 1);
    if (previous?.isConnected) previous.focus({ preventScroll: true });
    onClose?.(reason);
  };

  function onKey(e) {
    if (open[open.length - 1] !== api) return;
    e.stopPropagation();
    if (e.key === 'Escape' && dismissible) {
      e.preventDefault();
      close('dismiss');
    } else if (e.key === 'Tab') {
      const items = [...dialog.querySelectorAll('button:not(:disabled), input, select, a[href]')];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  append(dialog, [
    h('header', { class: 'modal-head' }, h('h2', { id: titleId }, title),
      dismissible && iconButton('close', '關閉', () => close('dismiss'))),
    h('div', { class: 'modal-body' }, body),
    actions.length > 0 && h('footer', { class: 'modal-actions' }, actions.map((a) => button(a.label, {
      variant: a.variant || 'secondary',
      iconName: a.icon,
      onClick: () => {
        if (!a.keepOpen) close('action');
        a.onClick?.();
      },
    }))),
  ]);
  backdrop.addEventListener('pointerdown', (e) => {
    if (e.target === backdrop && dismissible) close('dismiss');
  });

  api = { close, el: dialog };
  open.push(api);
  addEventListener('keydown', onKey, true);
  document.body.append(backdrop);
  // focusPrimary=false：避免遊戲中連按空白鍵直接觸發按鈕
  ((focusPrimary && dialog.querySelector('.modal-actions .btn-primary')) || dialog).focus({ preventScroll: true });
  return api;
}

export const modalOpen = () => open.length > 0;
export const closeAllModals = () => [...open].forEach((m) => m.close('navigate'));

export function confirmDialog(title, message, confirmLabel = '確定') {
  return new Promise((resolve) => {
    let answer = false;
    modal({
      title,
      body: h('p', {}, message),
      actions: [
        { label: '取消' },
        { label: confirmLabel, variant: 'primary', onClick: () => { answer = true; } },
      ],
      onClose: () => queueMicrotask(() => resolve(answer)),
    });
  });
}

export const emptyState = (title, text, action) => h('div', { class: 'empty' }, h('strong', {}, title), text && h('p', {}, text), action);
export const loading = (text = '載入中…') => h('div', { class: 'loading', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', {}, text));
