// Frosted glass: blurs whatever is behind a transparent window.
// Electron's own acrylic turns solid whenever the window is not focused, and the widget never is,
// so this asks Windows directly. Elsewhere, or if it fails, the page's own tint is used without blur.
const { nativeTheme } = require('electron');
let api = null;
if (process.platform === 'win32') {
  try {
    const koffi = require('koffi');
    const Accent = koffi.struct('AccentPolicy', { state: 'int', flags: 'int', color: 'uint32_t', animation: 'int' });
    koffi.struct('CompositionData', { attribute: 'int', data: koffi.pointer(Accent), size: 'size_t' });
    api = {
      compose: koffi.load('user32.dll').func('bool __stdcall SetWindowCompositionAttribute(intptr_t hwnd, CompositionData *data)'),
      dwm: koffi.load('dwmapi.dll').func('int __stdcall DwmSetWindowAttribute(intptr_t hwnd, uint32_t attribute, const int *value, uint32_t size)'),
    };
  } catch (e) { console.error('Glass is unavailable:', e.message); }
}
const ACCENT_POLICY = 19, ACRYLIC = 4, CORNERS = 33, ROUND = 2;

function apply(win) {
  if (!api || win.isDestroyed()) return false;
  const hwnd = win.getNativeWindowHandle().readBigInt64LE();
  const color = nativeTheme.shouldUseDarkColors ? 0x38201412 : 0x30ffffff; // alpha, blue, green, red
  api.dwm(hwnd, CORNERS, [ROUND], 4);
  return api.compose(hwnd, { attribute: ACCENT_POLICY, data: { state: ACRYLIC, flags: 0, color, animation: 0 }, size: 16 });
}

function glass(win) {
  const again = () => apply(win);
  win.on('show', again);
  nativeTheme.on('updated', again);
  win.on('closed', () => nativeTheme.off('updated', again));
  return apply(win);
}

module.exports = { glass };
