// Launches the real Electron app without a screen (Linux or macOS) against a throwaway copy of
// tests/fixtures/home and saves screenshots, so the UI can be reviewed without touching real configs.
//
//   npm run build && node scripts/shots.mjs --out /tmp/shots            # the built-in tour
//   node scripts/shots.mjs --out /tmp/shots --steps my-steps.json        # custom steps
//
// Steps file: a JSON array of [action, ...args]:
//   ["nav", "<end of file path, e.g. oh-my-opencode.json>"]  open a file from the sidebar
//   ["click", "<css/playwright selector>"]   ["text", "<visible text to click>"]
//   ["fill", "<selector>", "<value>"]  (presses Enter after)   ["scroll", <px>]   ["wait", <ms>]
//   ["key", "<key, e.g. Escape>"]   ["scheme", "dark"|"light"]  (emulate prefers-color-scheme)
//   ["shot", "<name>"]   ["eval", "<js expression>"]  (result printed)
//
// Linux needs Chromium's shared libraries. Without root they can be unpacked with
// `apt-get download <pkgs> && dpkg -x` into a folder named by CHROME_LIBS (default
// ~/.local/chromelibs/root/usr/lib/x86_64-linux-gnu). A Korean font is copied from SHOTS_FONT_DIR
// (default ~/.local/chromelibs/root/usr/share/fonts/truetype/nanum) when present.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const out = resolve(opt('out', join(tmpdir(), 'acm-shots')));
const stepsFile = opt('steps', null);

const TOUR = [
  ['nav', 'oh-my-opencode.json'],
  ['shot', '01-omoc-main'],
  ['scroll', 650],
  ['shot', '02-omoc-off-lists'],
  ['scroll', 1400],
  ['shot', '03-omoc-behaviour'],
  ['scroll', 0],
  ['click', "tr:has-text('oracle') button:has-text('자세히')"],
  ['shot', '04-omoc-agent-detail'],
  ['text', '전체 설정'],
  ['shot', '05-omoc-all'],
  ['text', '원본'],
  ['shot', '06-omoc-raw'],
  ['text', '5.x로 옮기기'],
  ['shot', '07-migrate-dialog'],
  ['click', ".modal button:has-text('취소')"],
  ['nav', 'omo.jsonc'],
  ['shot', '08-omo-empty'],
  ['nav', '.claude/settings.json'],
  ['shot', '09-claude-main'],
  ['nav', '.pi/agent/settings.json'],
  ['shot', '10-pi-main'],
  // Project scope (ACM_PROJECT preselects tests/fixtures/home/proj).
  ['nav', 'proj/.claude/settings.json'],
  ['shot', '13-claude-project'],
  ['nav', 'proj/.claude/settings.local.json'],
  ['shot', '14-claude-project-local'],
  ['nav', 'proj/.pi/settings.json'],
  ['shot', '15-pi-project'],
  ['nav', '.pi/agent/settings.json'],
  ['click', 'button.primary.add-btn'],
  ['shot', '11-add-setting-palette'],
  // Model id hint: a typo close to another model in the file gets an amber border + tooltip.
  ['key', 'Escape'],
  ['nav', 'oh-my-opencode.json'],
  ['fill', "tr:has-text('explore') input.cell", 'google/gemini-3-prp'],
  ['eval', `document.querySelector("tr:has(strong) input.cell.warn")?.title ?? 'NO WARNING'`],
  ['shot', '12-model-hint'],
  // Palette also finds already-set items by name or current value (agents.<name>, "opus").
  ['click', 'button.primary.add-btn'],
  // ("fill" would press Enter and pick the first hit, so set the value like typing does.)
  ['eval', `(() => { const i = document.querySelector('.palette input.search-big'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'oracle'); i.dispatchEvent(new Event('input', { bubbles: true })); return 'typed'; })()`],
  ['wait', 200],
  ['shot', '29-palette-value-search'],
  ['key', 'Escape'],
  // Bulk model replace: pick a model, type the new one, preview, apply as one edit.
  ['select', '.bulk-model select', 'openai/gpt-5.2'],
  ['fill', '.bulk-model input', 'openai/gpt-5.3'],
  ['shot', '26-bulk-model-preview'],
  ['click', '.bulk-model button'],
  ['shot', '27-bulk-model-applied'],
  // fallback_models line editor: add two entries (Enter), badge shows in the table row.
  ['click', "tr:has-text('oracle') button:has-text('자세히')"],
  ['fill', '.fallback-editor input', 'openai/gpt-5.2'],
  ['key', 'Enter'],
  ['fill', '.fallback-editor input', 'google/gemini-3-pro'],
  ['key', 'Enter'],
  ['shot', '28-fallback-editor'],
  // Keyboard: Ctrl+S opens the save review (never writes); Esc closes it; Tab shows the focus ring.
  ['key', 'Control+s'],
  ['wait', 300],
  ['shot', '16-save-shortcut-review'],
  ['key', 'Escape'],
  ['key', 'Tab'],
  ['key', 'Tab'],
  ['shot', '17-focus-ring'],
  // Focus trap: Tab inside the palette must stay in the dialog; Esc gives focus back; Ctrl+2 switches tabs.
  ['key', 'Control+k'],
  ['key', 'Tab'],
  ['key', 'Tab'],
  ['key', 'Shift+Tab'],
  ['eval', `document.activeElement.closest('.modal') ? 'IN MODAL' : 'ESCAPED'`],
  ['shot', '24-palette-focus-trap'],
  ['key', 'Escape'],
  ['eval', `document.activeElement.closest('.modal') ? 'STILL IN MODAL' : 'FOCUS RETURNED: ' + document.activeElement.tagName`],
  ['key', 'Control+2'],
  ['eval', `document.querySelector('[role=tab][aria-selected=true]')?.textContent ?? 'NO TAB'`],
  ['shot', '25-tab-shortcut'],
  // Tab bar arrows (roving tabindex): focus the selected tab, ArrowRight moves selection and focus to the raw tab.
  ['eval', `document.querySelector('[role=tab][aria-selected=true]').focus()`],
  ['key', 'ArrowRight'],
  ['wait', 100],
  ['eval', `'TAB ' + document.activeElement.textContent + ' tabindex=' + document.activeElement.tabIndex + ' panel=' + (document.querySelector('[role=tabpanel]') ? 'yes' : 'no')`],
  // Raw editor: Tab inserts spaces; Esc then Tab leaves the editor (no keyboard trap).
  ['click', 'textarea.raw'],
  ['key', 'Escape'],
  ['key', 'Tab'],
  ['eval', `document.activeElement.tagName === 'TEXTAREA' ? 'TRAPPED' : 'LEFT EDITOR: ' + document.activeElement.tagName`],
  ['shot', '26-raw-editor-hint'],
  ['key', 'Control+1'],
  // Sidebar: roving tabindex, arrows move focus only.
  ['click', 'button.nav >> nth=0'],
  ['key', 'ArrowDown'],
  ['eval', `'sidebar tab stops: ' + [...document.querySelectorAll('button.nav')].filter((b) => b.tabIndex === 0).length + ', focus: ' + document.activeElement.getAttribute('title')`],
  ['shot', '32-sidebar-arrow-focus'],
  ['nav', 'oh-my-opencode.json'],
  ['click', "button:has-text('점검')"],
  ['shot', '33-diagnose-list'],
  // Backups: save once (creates a backup of the existing file), open the panel, then compare.
  ['key', 'Control+s'],
  ['wait', 300],
  ['click', '.modal button.primary'],
  ['wait', 500],
  ['text', '백업'],
  ['wait', 300],
  ['shot', '18-backups-panel'],
  ['text', '현재와 비교'],
  ['wait', 300],
  ['shot', '19-backup-compare'],
  ['key', 'Escape'],
  // Dark color scheme: main view, amber model hint, sidebar, migrate dialog.
  ['scheme', 'dark'],
  ['nav', 'oh-my-opencode.json'],
  ['shot', '20-dark-main'],
  ['nav', '.claude/settings.json'],
  ['shot', '21-dark-claude'],
  ['nav', 'oh-my-opencode.json'],
  ['text', '5.x로 옮기기'],
  ['shot', '22-dark-migrate-dialog'],
  ['click', ".modal button:has-text('취소')"],
  ['scheme', 'light'],
  // Last, because the unsaved edit would trigger a leave-confirm on navigation. New project file: raw-edit a file that does not exist yet; the save review says it will be created.
  ['nav', 'proj/CLAUDE.local.md'],
  ['fill', 'textarea', '# 메모\n'],
  ['key', 'Control+s'],
  ['wait', 300],
  ['shot', '23-new-file-review'],
  ['key', 'Escape'],
];

const steps = stepsFile ? JSON.parse(readFileSync(stepsFile, 'utf8')) : TOUR;

// playwright-core is a devDependency; it drives Electron and needs no browser download.
const { _electron } = await import('playwright-core');

const electronBin = join(ROOT, 'node_modules', 'electron', 'dist', process.platform === 'darwin' ? 'Electron.app/Contents/MacOS/Electron' : 'electron');
if (!existsSync(electronBin)) {
  console.error(`Electron binary missing (${electronBin}). Run: node node_modules/electron/install.js`);
  process.exit(1);
}
if (!existsSync(join(ROOT, 'dist', 'index.html')) || !existsSync(join(ROOT, 'dist-electron', 'main.cjs'))) {
  console.error('Build first: npm run build');
  process.exit(1);
}

// Fresh fake home each run.
const home = mkdtempSync(join(tmpdir(), 'acm-home-'));
cpSync(join(ROOT, 'tests', 'fixtures', 'home'), home, { recursive: true });
const fontDir = process.env.SHOTS_FONT_DIR ?? join(homedir(), '.local/chromelibs/root/usr/share/fonts/truetype/nanum');
if (existsSync(fontDir)) {
  mkdirSync(join(home, '.fonts'), { recursive: true });
  for (const f of readdirSync(fontDir)) cpSync(join(fontDir, f), join(home, '.fonts', f));
}
const libs = process.env.CHROME_LIBS ?? join(homedir(), '.local/chromelibs/root/usr/lib/x86_64-linux-gnu');
mkdirSync(out, { recursive: true });

const errors = [];
const app = await _electron.launch({
  executablePath: electronBin,
  args: [ROOT, ...(process.platform === 'linux' ? ['--ozone-platform=headless', '--no-sandbox', '--disable-gpu'] : [])],
  cwd: ROOT,
  env: { ...process.env, HOME: home, XDG_CONFIG_HOME: '', OPENCODE_CONFIG_DIR: '', ...(existsSync(libs) ? { LD_LIBRARY_PATH: libs } : {}), ELECTRON_DISABLE_SECURITY_WARNINGS: '1', ACM_NO_CLOSE_GUARD: '1', ACM_PROJECT: join(home, 'proj') },
  timeout: 60_000,
});
try {
  const win = await app.firstWindow();
  win.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await win.setViewportSize({ width: 1280, height: 820 });
  await win.waitForSelector('.sidebar .nav', { timeout: 20_000 });
  const shots = [];
  for (const [action, a, b] of steps) {
    try {
      if (action === 'nav') await win.locator(`button.nav[title$="${a}"]`).first().click();
      else if (action === 'click') await win.locator(a).first().click({ timeout: 5000 });
      else if (action === 'select') await win.locator(a).first().selectOption(String(b), { timeout: 5000 });
      else if (action === 'text') await win.getByText(a, { exact: false }).first().click({ timeout: 5000 });
      else if (action === 'fill') {
        const el = win.locator(a).first();
        await el.fill(String(b), { timeout: 5000 });
        await el.press('Enter');
      } else if (action === 'scroll') await win.evaluate((px) => document.querySelector('.target-body')?.scrollTo(0, px), Number(a));
      else if (action === 'key') await win.keyboard.press(String(a));
      else if (action === 'scheme') await win.emulateMedia({ colorScheme: String(a) });
      else if (action === 'wait') await win.waitForTimeout(Number(a));
      else if (action === 'eval') console.log(`eval ${a} →`, await win.evaluate(a));
      else if (action === 'shot') {
        await win.waitForTimeout(350);
        const file = join(out, `${a}.png`);
        await win.screenshot({ path: file });
        shots.push(file);
      } else throw new Error(`unknown action ${action}`);
      if (action !== 'shot' && action !== 'eval') await win.waitForTimeout(250);
    } catch (e) {
      errors.push(`step ${JSON.stringify([action, a, b])} failed: ${e.message.split('\n')[0]}`);
    }
  }
  writeFileSync(join(out, 'errors.txt'), errors.join('\n'));
  console.log(`${shots.length} screenshots in ${out}${errors.length ? `, ${errors.length} problems (see errors.txt)` : ''}`);
  for (const s of shots) console.log(s);
  for (const e of errors) console.log(e);
} finally {
  await app.close();
  rmSync(home, { recursive: true, force: true });
}
