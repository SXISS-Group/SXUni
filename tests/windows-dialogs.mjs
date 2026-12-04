import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Start an isolated SXUni build with a synthetic profile and CDP bound to loopback.
const port = process.env.SXUNI_QA_PORT ?? "17499";
const output = process.env.SXUNI_QA_OUTPUT ?? "output/stage03-regression";
await mkdir(output, { recursive: true });
let target;
for (let retry = 0; retry < 30 && !target; retry++) {
  try {
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    target = tabs.find(tab => new URL(tab.url).hostname === "tauri.localhost" && tab.type === "page");
  } catch {}
  if (!target) await delay(500);
}
assert(target, "Expected an isolated WebView2 CDP target");
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});
let next = 0;
const requests = new Map();
socket.addEventListener("message", event => {
  const { id, result, error } = JSON.parse(event.data);
  const request = requests.get(id);
  if (!request) return;
  requests.delete(id);
  if (error) request.reject(Error(error.message)); else request.resolve(result);
});
function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++next;
    requests.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(fn, value) {
  const result = await call("Runtime.evaluate", {
    expression: `(${fn})(${JSON.stringify(value) ?? ""})`, returnByValue: true, awaitPromise: true,
  });
  assert(!result.exceptionDetails, JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function click(label, selector = "button") {
  for (let retry = 0; retry < 25; retry++) {
    const point = await evaluate(({ label, selector }) => {
      const active = [...document.querySelectorAll("dialog:modal")].at(-1) ?? document;
      const matches = [...active.querySelectorAll(selector)].filter(element =>
        !element.disabled && (label === null || [element.textContent.trim(), element.title, element.getAttribute("aria-label")].includes(label)));
      for (const element of matches) {
        if (!element.getClientRects().length) continue;
        element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
        const bounds = element.getBoundingClientRect();
        const x = bounds.x + bounds.width / 2;
        const y = bounds.y + bounds.height / 2;
        if (element.contains(document.elementFromPoint(x, y))) return { x, y };
      }
      return null;
    }, { label, selector });
    if (point) {
      await call("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point });
      await call("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point });
      return;
    }
    await delay(250);
  }
  throw Error(`Control is not mouse-clickable: ${label ?? selector}`);
}
async function type(selector, text) {
  await click(null, selector);
  await call("Input.insertText", { text });
}
async function screenshot(name) {
  await delay(350);
  const { data } = await call("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}
async function assertClosed() {
  for (let retry = 0; retry < 30; retry++) {
    if (await evaluate(() => document.querySelectorAll("dialog:modal").length === 0)) return;
    await delay(250);
  }
  const contents = await evaluate(() => document.body.innerText.slice(0, 1000));
  assert.fail("Dialog did not close. " + contents);
}
try {
  await call("Page.enable");
  if (process.argv.includes("--legal")) {
    await click("Настройки SXUni");
    for (const label of ["Вуз", "Ария", "Уведомления", "Темы", "Парсер", "Синхронизация", "Обновления", "О приложении"]) {
      await click(label, ".sx-segments button");
    }
    for (const width of [320, 390, 720, 1280, 1920]) {
      await call("Emulation.setDeviceMetricsOverride", { width, height: 840, deviceScaleFactor: 1, mobile: false });
      await click("Лицензия шрифта Inter");
      assert(await evaluate(() => {
        const text = document.querySelector("dialog:modal pre");
        return text.textContent.includes("SIL OPEN FONT LICENSE") && getComputedStyle(text).userSelect === "text";
      }));
      await screenshot("inter-" + width);
      await click("Закрыть");
      await assertClosed();
    }
    await click("Сторонние компоненты");
    await click("Закрыть");
    await click("Политика конфиденциальности");
    await screenshot("privacy");
    await call("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await call("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await assertClosed();
    console.log("Legal controls passed WebView2 hit-testing");
  } else if (process.argv.includes("--verify-persisted")) {
    await click("Заметки", "nav button");
    await click(null, ".sx-note-list li:first-child > button");
    assert(await evaluate(() => document.querySelector("dialog:modal textarea")?.value === "QA linked"));
    await click("Удалить");
    await click("Удалить");
    await assertClosed();
    console.log("Linked note survived process restart and was deleted");
  } else {
  for (let retry = 0; retry < 30 && !await evaluate(() => Boolean(window.__TAURI_INTERNALS__?.invoke)); retry++) await delay(250);
  await evaluate(async () => {
    for (const [index, title] of ["QA History A", "QA History B"].entries()) {
      await window.__TAURI_INTERNALS__.invoke("save_chat_thread", {
        thread: { id: "4c82bc09-8acc-4550-88ad-afab4ee3600" + index, title, updated_at: Math.floor(Date.now() / 1000),
          messages: [{ role: "user", content: title }, { role: "assistant", content: "QA response " + index }] },
      });
    }
  });
  await call("Page.reload");
  await click("Ария", "nav button");
  await click("История чатов");
  await screenshot("history");
  await click("QA History A");
  await assertClosed();
  assert(await evaluate(() => document.body.innerText.includes("QA response 0")));
  await click("История чатов");
  await click("QA History B");
  await assertClosed();
  assert(await evaluate(() => document.body.innerText.includes("QA response 1")));
  await click("Шаблоны запросов");
  await type('input[placeholder="Название кнопки пресета"]', "QA template");
  await type("textarea", "QA prompt");
  await screenshot("template");
  await click("Сохранить");
  await assertClosed();
  await click("Редактировать шаблон QA template");
  await type('input[placeholder="Название кнопки пресета"]', " updated");
  await click("Сохранить");
  await assertClosed();
  await click("QA template updated");
  assert(await evaluate(() => [...document.querySelectorAll("textarea")].some(input => input.value === "QA prompt")));
  await click("Удалить шаблон QA template updated");
  await click("Копировать ответ");
  for (let retry = 0; retry < 20 && !await evaluate(() => document.body.textContent.includes("Ответ скопирован")); retry++) await delay(50);
  assert(await evaluate(() => document.body.textContent.includes("Ответ скопирован")));
  await click("Новый чат");
  assert(await evaluate(() => !document.body.innerText.includes("QA response 1")));
  await click("Заметки", "nav button");
  await click("Новая");
  await click("Отмена");
  await assertClosed();
  await click("Новая");
  await type('input:not([type="date"]):not([type="checkbox"])', "QA discard");
  await click("Закрыть редактор");
  await screenshot("discard");
  await click("Не сохранять");
  await assertClosed();
  await click("Новая");
  await type('input:not([type="date"]):not([type="checkbox"])', "QA regression note");
  await type("textarea", "Synthetic text");
  await screenshot("notebook");
  await click("Сохранить");
  await assertClosed();
  await click(null, ".sx-note-list li:first-child > button");
  await click("Удалить");
  await screenshot("delete");
  await click("Удалить");
  await assertClosed();
  await click("Расписание", "nav button");
  await click("+ Заметка");
  await type("textarea", "QA linked");
  await screenshot("schedule-note");
  await click("Сохранить");
  await assertClosed();
  await click("Настройки SXUni");
  for (const label of ["Вуз", "Ария", "Уведомления", "Темы", "Парсер", "Синхронизация", "Обновления"]) {
    await click(label, '.sx-segments[aria-label] button');
    await delay(420);
    if (label === "Вуз") await screenshot("schedule-settings");
    if (label === "Уведомления") await screenshot("notification-settings");
    if (label === "Темы" && process.argv.includes("--extended")) {
      for (const [index, title] of [
        "SX Lavender Glass", "Material You · системный режим", "Material You · светлая",
        "Material You · тёмная", "AMOLED Deep Purple", "Cyber Mint Glass", "Свой HEX-цвет (Конструктор)",
      ].entries()) {
        await click(title, "button span");
        await screenshot("theme-" + index);
      }
    }
    if (label === "Синхронизация" && process.argv.includes("--extended")) {
      await click("Разрешить входящий обмен");
      await click("Продолжить");
      for (let retry = 0; retry < 20 && !await evaluate(() => Boolean(document.querySelector('img[alt="Одноразовый QR-код сопряжения"]')?.complete)); retry++) await delay(150);
      assert(await evaluate(() => Boolean(document.querySelector('img[alt="Одноразовый QR-код сопряжения"]')?.naturalWidth)));
      // Round-trip the native screen's PNG through the same file-input handler used by the picker.
      assert(await evaluate(() => {
        const image = document.querySelector('img[alt="Одноразовый QR-код сопряжения"]');
        const [header, encoded] = image.src.split(",");
        if (header !== "data:image/png;base64") return false;
        const data = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
        const files = new DataTransfer();
        files.items.add(new File([data], "pairing.png", { type: "image/png" }));
        const picker = document.querySelector('input[accept="image/*"]');
        picker.files = files.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      }));
      await click("Отмена", 'form[aria-label="Сопряжение"] button');
      await click("Отозвать разрешение");
    }
  }
  if (process.argv.includes("--extended")) {
    for (const width of [320, 390, 720, 1280, 1920]) {
      await call("Emulation.setDeviceMetricsOverride", { width, height: 840, deviceScaleFactor: 1, mobile: false });
      await delay(250);
      assert(await evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Horizontal overflow at " + width);
      await screenshot("settings-" + width);
    }
    await call("Emulation.clearDeviceMetricsOverride");
  }
  await click(null, 'label:has(input[role="switch"]) input[role="switch"]');
  await click("Настройки SXUni");
  await screenshot("settings-confirmation");
  await click("Продолжить редактирование");
  await assertClosed();
  await click("Настройки SXUni");
  await click("Не сохранять");
  await assertClosed();
  console.log("Passed native pointer hit-testing for settings, notes, history and templates");
  }
} catch (error) {
  await screenshot("failure");
  throw error;
} finally {
  socket.close();
}
