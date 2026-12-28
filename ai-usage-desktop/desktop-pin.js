// Keeps the widget on the desktop, behind every other window.
// Windows has no such window type, so: make the desktop (Progman) its owner, which keeps it visible
// through "Show desktop" (Win+D), and put it at the bottom of the window order.
let api = null;
if (process.platform === 'win32') {
  try {
    const user32 = require('koffi').load('user32.dll');
    api = {
      find: user32.func('intptr_t __stdcall FindWindowW(str16 cls, str16 title)'),
      setLong: user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)'),
      setPos: user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int w, int h, uint32_t flags)'),
      foreground: user32.func('intptr_t __stdcall GetForegroundWindow()'),
      next: user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)'),
      visible: user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)'),
      minimized: user32.func('bool __stdcall IsIconic(intptr_t hwnd)'),
      className: user32.func('int __stdcall GetClassNameW(intptr_t hwnd, void *buf, int max)'),
    };
  } catch (e) { console.error('Desktop pinning is unavailable:', e.message); }
}
const GWLP_HWNDPARENT = -8, GW_HWNDNEXT = 2, HWND_BOTTOM = 1, NOSIZE_NOMOVE_NOACTIVATE = 0x13;
const handle = win => win.getNativeWindowHandle().readBigInt64LE();
const toBack = win => api.setPos(handle(win), HWND_BOTTOM, 0, 0, 0, 0, NOSIZE_NOMOVE_NOACTIVATE);

function isDesktop(hwnd) {
  const buf = Buffer.alloc(128);
  const n = api.className(hwnd, buf, 64);
  return ['Progman', 'WorkerW'].includes(buf.toString('utf16le', 0, n * 2));
}

function pinToDesktop(win) {
  if (!api || win.isDestroyed()) return;
  const desktop = api.find('Progman', null);
  if (desktop) api.setLong(handle(win), GWLP_HWNDPARENT, desktop);
  toBack(win);
}

// Restoring windows after "Show desktop" can leave one behind the widget. Only act when that has happened,
// and never while the desktop is in front: moving the widget moves the desktop too, which would cancel Win+D.
function keepBehind(win) {
  if (!api || win.isDestroyed()) return;
  const front = api.foreground();
  if (!front || isDesktop(front)) return;
  let h = handle(win);
  for (let i = 0; i < 500 && (h = api.next(h, GW_HWNDNEXT)); i++) {
    if (isDesktop(h)) return;
    if (api.visible(h) && !api.minimized(h)) return toBack(win);
  }
}

module.exports = { pinToDesktop, keepBehind };
