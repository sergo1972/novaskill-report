// Прогоняет bot/Code.gs на подставных сервисах Google: без сети и без таблицы.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../bot/Code.gs', import.meta.url), 'utf8');

function makeBot({ maxRows = 1000, broken = false } = {}) {
  const rows = [];
  const logs = [];
  const sent = [];
  const cache = new Map();
  const props = new Map([['BOT_TOKEN', 'token'], ['WEBHOOK_KEY', 'secret'], ['WEBAPP_URL', 'https://example.test/exec']]);

  const range = (r, c, h, w) => {
    if (r + h - 1 > maxRows) throw new Error('координаты вне таблицы');
    return cells(r, c, h, w);
  };
  const cells = (r, c, h, w) => ({
    setValues(values) {
      values.forEach((line, i) => {
        rows[r - 1 + i] ??= [];
        line.forEach((v, j) => { rows[r - 1 + i][c - 1 + j] = v; });
      });
      return this;
    },
    getDisplayValues: () => Array.from({ length: h }, (_, i) =>
      Array.from({ length: w }, (_, j) => String(rows[r - 1 + i]?.[c - 1 + j] ?? ''))),
    setFontWeight() { return this; },
    setNumberFormat() { return this; }
  });
  const sheet = {
    getLastRow: () => rows.length,
    getMaxRows: () => maxRows,
    insertRowAfter() { maxRows += 1; },
    getRange: (r, c, h = 1, w = 1) => range(r, c, h, w),
    setFrozenRows() {},
    getSheetId: () => 7
  };
  const context = {
    console: { log() {}, error: (line) => logs.push(line) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: () => { if (broken) throw new Error('таблица недоступна'); return sheet; },
        toast() {},
        getUrl: () => 'https://docs.google.com/spreadsheets/d/x/edit?a=1'
      }),
      flush() {}
    },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => props.get(k) ?? null,
      setProperty: (k, v) => props.set(k, v)
    }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    HtmlService: { createHtmlOutput: (html) => ({ html }) },
    Utilities: { formatDate: () => '23.12.2026 14:00:00', getUuid: () => 'a-b', sleep() {} },
    UrlFetchApp: { fetch: (url, options) => {
      sent.push({ url, body: JSON.parse(options.payload) });
      return { getContentText: () => JSON.stringify({ ok: true, result: {} }) };
    } }
  };
  vm.createContext(context);
  vm.runInContext(source, context);

  let id = 0;
  const post = (text, { key = 'secret', updateId = ++id, field = 'text', kind = 'message' } = {}) => context.doPost({
    parameter: { key },
    postData: { contents: JSON.stringify({ update_id: updateId, [kind]: { chat: { id: 1 }, [field]: text } }) }
  });
  return { context, rows, sent, logs, post };
}

test('email попадает в таблицу, бот отвечает номером строки', () => {
  const bot = makeBot();
  bot.post('Ivan.Petrov+test@Example.com');
  assert.deepEqual(bot.rows[0], ['№', 'Email', 'Добавлен (МСК)']);
  assert.deepEqual(bot.rows[1], ['=ROW()-1', 'ivan.petrov+test@example.com', '23.12.2026 14:00:00']);
  assert.match(bot.sent[0].body.text, /Записал ivan\.petrov\+test@example\.com, строка 2/);
});

test('повторный адрес не дублируется', () => {
  const bot = makeBot();
  bot.post('a@b.ru');
  bot.post('A@B.RU');
  assert.equal(bot.rows.length, 2);
  assert.match(bot.sent[1].body.text, /уже есть в таблице, строка 2/);
});

test('несколько адресов в одном сообщении', () => {
  const bot = makeBot();
  bot.post('Пишите на a@b.ru, c@d.com; ещё раз a@b.ru.');
  assert.deepEqual(bot.rows.slice(1).map((r) => r[1]), ['a@b.ru', 'c@d.com']);
});

test('повтор того же запроса от Telegram ничего не меняет', () => {
  const bot = makeBot();
  bot.post('a@b.ru', { updateId: 5 });
  bot.post('a@b.ru', { updateId: 5 });
  assert.equal(bot.rows.length, 2);
  assert.equal(bot.sent.length, 1);
});

test('чужой запрос без ключа отброшен', () => {
  const bot = makeBot();
  bot.post('a@b.ru', { key: 'wrong' });
  assert.equal(bot.rows.length, 0);
  assert.equal(bot.sent.length, 0);
});

test('текст без адреса и /start не пишут в таблицу', () => {
  const bot = makeBot();
  bot.post('/start');
  bot.post('привет');
  bot.post('не@адрес');
  assert.deepEqual(bot.rows.map((r) => r[1]), ['Email']); // только шапка
  assert.equal(bot.sent.length, 3);
});

test('подпись к картинке и кириллический домен', () => {
  const bot = makeBot();
  bot.post('почта: info@школа.рф', { field: 'caption' });
  assert.equal(bot.rows[1][1], 'info@школа.рф');
});

test('адрес не может стать формулой', () => {
  const bot = makeBot();
  bot.post('=IMPORTXML(1)a@b.ru +c@d.ru');
  for (const row of bot.rows.slice(1)) assert.doesNotMatch(row[1], /^[=+\-@]/);
});

test('таблица недоступна: бот просит прислать ещё раз, а не молчит', () => {
  const bot = makeBot({ broken: true });
  bot.post('a@b.ru');
  assert.equal(bot.sent.length, 1);
  assert.match(bot.sent[0].body.text, /Не получилось записать/);
});

test('пустые строки на листе кончились: бот добавляет новую', () => {
  const bot = makeBot({ maxRows: 2 });
  bot.post('a@b.ru');
  bot.post('c@d.ru');
  assert.deepEqual(bot.rows.slice(1).map((r) => r[1]), ['a@b.ru', 'c@d.ru']);
});

test('исправленное сообщение тоже читается', () => {
  const bot = makeBot();
  bot.post('ivan@gmailcom');
  bot.post('ivan@gmail.com', { kind: 'edited_message' });
  assert.equal(bot.rows[1][1], 'ivan@gmail.com');
});

test('забытый пробел и знак & не портят адрес', () => {
  const bot = makeBot();
  bot.post('ivan@mail.ru.Спасибо');
  bot.post('r&d@company.com, info@site.рф');
  assert.deepEqual(bot.rows.slice(1).map((r) => r[1]), ['ivan@mail.ru', 'r&d@company.com', 'info@site.рф']);
});

test('ответ на длинный список короче лимита Telegram', () => {
  const bot = makeBot();
  bot.post(Array.from({ length: 150 }, (_, i) => `long.address.number${i}@example.com`).join(' '));
  assert.equal(bot.rows.length, 151);
  assert.equal(bot.sent[0].body.text, 'Записал адресов: 150. Уже были в таблице: 0.');
});

test('токен не попадает в журнал ошибок', () => {
  const bot = makeBot();
  bot.context.UrlFetchApp.fetch = () => { throw new Error('Timeout: https://api.telegram.org/bot111:TOKEN-x/sendMessage'); };
  bot.post('a@b.ru');
  assert.equal(bot.logs.length, 1);
  assert.doesNotMatch(bot.logs[0], /TOKEN/);
});

test('первый запрос к Telegram не прошёл: бот пробует ещё раз и отвечает', () => {
  const bot = makeBot();
  const fetch = bot.context.UrlFetchApp.fetch;
  let calls = 0;
  bot.context.UrlFetchApp.fetch = (...args) => {
    if (++calls === 1) throw new Error('Address unavailable');
    return fetch(...args);
  };
  bot.post('a@b.ru');
  assert.equal(bot.sent.length, 1);
  assert.equal(bot.logs.length, 0);
});

test('ошибка подключения не показывает токен', () => {
  const bot = makeBot();
  bot.context.UrlFetchApp.fetch = () => { throw new Error('Address unavailable: https://api.telegram.org/bot111:TOKEN-x/setWebhook'); };
  bot.context.PropertiesService.getScriptProperties().setProperty('WEBAPP_URL', 'https://example.com/exec');
  assert.throws(() => bot.context.connect(), (err) => /bot\*\*\*/.test(err.message) && !/TOKEN/.test(err.message));
});
