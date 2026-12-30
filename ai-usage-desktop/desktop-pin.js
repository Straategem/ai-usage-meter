// Keeps the widget on the desktop, behind every other window.
// Windows has no such window type, so: make the desktop (Progman) its owner, which keeps it visible
// through "Show desktop" (Win+D), and put it at the bottom of the window order.
let api = null;
if (process.platform === 'win32') {
  try {
    const koffi = require('koffi'), user32 = koffi.load('user32.dll');
    const Point = koffi.struct('POINT', { x: 'long', y: 'long' });
    api = {
      find: user32.func('intptr_t __stdcall FindWindowW(str16 cls, str16 title)'),
      setLong: user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)'),
      setPos: user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int w, int h, uint32_t flags)'),
      foreground: user32.func('intptr_t __stdcall GetForegroundWindow()'),
      next: user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)'),
      visible: user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)'),
      minimized: user32.func('bool __stdcall IsIconic(intptr_t hwnd)'),
      cursor: user32.func('__stdcall', 'GetCursorPos', 'bool', [koffi.out(koffi.pointer(Point))]),
      send: user32.func('intptr_t __stdcall SendMessageW(intptr_t hwnd, uint32_t msg, intptr_t wParam, intptr_t lParam)'),
      post: user32.func('bool __stdcall PostMessageW(intptr_t hwnd, uint32_t msg, intptr_t wParam, intptr_t lParam)'),
      className: user32.func('int __stdcall GetClassNameW(intptr_t hwnd, void *buf, int max)'),
    };
  } catch (e) { console.error('Desktop pinning is unavailable:', e.message); }
}
const GWLP_HWNDPARENT = -8, GW_HWNDNEXT = 2, HWND_BOTTOM = 1, NOSIZE_NOMOVE_NOACTIVATE = 0x213; // 0x200 leaves the desktop, and anything else it owns, where they are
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

// A press on a drag area normally becomes a drag only once the mouse has moved a little inside that area. A quick
// flick is out of the bar by then and nothing happened. So ask Windows to start moving the window at the press.
// The press itself goes to the page's own window inside this one; this one is told of it with WM_PARENTNOTIFY.
const WM_PARENTNOTIFY = 0x210, WM_LBUTTONDOWN = 0x201, WM_NCHITTEST = 0x84, WM_SYSCOMMAND = 0x112, SC_DRAGMOVE = 0xf012, HTCAPTION = 2;
function dragAtOnce(win) {
  if (!api) return;
  win.hookWindowMessage(WM_PARENTNOTIFY, w => {
    if (w.readUInt16LE() !== WM_LBUTTONDOWN) return;
    const p = [null]; if (!api.cursor(p)) return;
    const at = (p[0].y & 0xffff) * 65536 + (p[0].x & 0xffff), h = handle(win);
    if (Number(api.send(h, WM_NCHITTEST, 0, at)) === HTCAPTION) api.post(h, WM_SYSCOMMAND, SC_DRAGMOVE, at);
  });
}

module.exports = { pinToDesktop, keepBehind, dragAtOnce };
