/**
 * Telegram-бот, который складывает присланные email на лист «Задача 2».
 *
 * Скрипт привязан к Google-таблице: таблица и есть база данных, отдельного
 * сервера нет. Telegram сам вызывает doPost по адресу веб-приложения.
 *
 * Токен бота и ключ вебхука лежат в свойствах скрипта, в коде их нет.
 *
 * @OnlyCurrentDoc — скрипт видит только эту таблицу, а не весь Диск.
 */

const SHEET_NAME = 'Задача 2';
const HEADERS = ['№', 'Email', 'Добавлен (МСК)'];
const TIME_ZONE = 'Europe/Moscow';
const SEEN_SECONDS = 6 * 60 * 60;

const EMAIL_RE =
  /[\p{L}\p{N}_][\p{L}\p{N}._%+&'-]*@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(?:xn--[a-z0-9-]+|\p{L}{2,})/giu;

// ---------- Вебхук ----------

function doPost(e) {
  // HtmlService отвечает кодом 200. ContentService ответил бы редиректом 302,
  // Telegram принял бы его за ошибку и присылал одно сообщение снова и снова.
  const done = HtmlService.createHtmlOutput('ok');
  try {
    const key = prop_('WEBHOOK_KEY');
    if (!key || !e || !e.parameter || e.parameter.key !== key) return done;
    handleUpdate_(JSON.parse(e.postData.contents));
  } catch (err) {
    logError_(err);
  }
  return done;
}

function doGet() {
  return HtmlService.createHtmlOutput('Бот работает. Напишите ему в Telegram.');
}

function handleUpdate_(update) {
  const message = update.message || update.edited_message;
  if (!message || !message.chat) return;

  const cache = CacheService.getScriptCache();
  const seenKey = 'update_' + update.update_id;
  if (cache.get(seenKey)) return;

  const text = message.text || message.caption || '';
  const emails = findEmails(text);
  let reply;

  if (emails.length) {
    try {
      reply = describe_(saveEmails_(emails));
    } catch (err) {
      logError_(err);
      reply = 'Не получилось записать в таблицу. Пришлите адрес ещё раз через минуту.';
    }
  } else if (/^\/start/.test(text)) {
    reply = 'Привет! Пришлите email, и я запишу его в Google-таблицу на лист «Задача 2». ' +
      'Можно несколько адресов одним сообщением.';
  } else {
    reply = 'Не вижу здесь email. Пришлите адрес вида name@example.com.';
  }

  cache.put(seenKey, '1', SEEN_SECONDS);
  send_(message.chat.id, reply);
}

// ---------- Email ----------

/** Все адреса из текста: в нижнем регистре и без повторов. */
function findEmails(text) {
  const found = String(text || '').match(EMAIL_RE) || [];
  return Array.from(new Set(found.map(function (email) {
    // «ivan@mail.ru.Спасибо»: забыли пробел, русское слово прилипло к домену.
    return email.toLowerCase().replace(/(\.[a-z]{2,})\.?[а-яё]+$/, '$1');
  })));
}

/** Дописывает новые адреса. Уже записанный адрес второй раз не добавляет. */
function saveEmails_(emails) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = sheet_();
    const count = sheet.getLastRow() - 1;
    const rowByEmail = new Map();
    if (count > 0) {
      sheet.getRange(2, 2, count, 1).getDisplayValues().forEach(function (row, i) {
        const value = row[0].trim().toLowerCase();
        if (value && !rowByEmail.has(value)) rowByEmail.set(value, i + 2);
      });
    }

    const now = Utilities.formatDate(new Date(), TIME_ZONE, 'dd.MM.yyyy HH:mm:ss');
    return emails.map(function (email) {
      if (rowByEmail.has(email)) return { email: email, row: rowByEmail.get(email), added: false };
      const row = sheet.getLastRow() + 1;
      if (row > sheet.getMaxRows()) sheet.insertRowAfter(sheet.getMaxRows());
      sheet.getRange(row, 2, 1, 2).setNumberFormat('@');
      // Номер формулой: если строку удалят, нумерация не собьётся.
      sheet.getRange(row, 1, 1, 3).setValues([['=ROW()-1', email, now]]);
      return { email: email, row: row, added: true };
    });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function describe_(results) {
  if (results.length > 20) { // длинный список не влезет в одно сообщение Telegram
    const added = results.filter(function (item) { return item.added; }).length;
    return 'Записал адресов: ' + added + '. Уже были в таблице: ' + (results.length - added) + '.';
  }
  return results.map(function (item) {
    return item.added
      ? 'Записал ' + item.email + ', строка ' + item.row + '.'
      : item.email + ' уже есть в таблице, строка ' + item.row + '.';
  }).join('\n');
}

function sheet_() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = book.getSheetByName(SHEET_NAME) || book.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// ---------- Telegram ----------

function send_(chatId, text) {
  const payload = { chat_id: chatId, text: text };
  try {
    const book = SpreadsheetApp.getActiveSpreadsheet();
    const url = book.getUrl().split('?')[0] + '#gid=' + sheet_().getSheetId();
    payload.reply_markup = { inline_keyboard: [[{ text: 'Открыть таблицу', url: url }]] };
  } catch (err) {
    logError_(err); // таблица недоступна: ответ уйдёт без кнопки
  }
  return telegram_('sendMessage', payload);
}

function telegram_(method, payload, token) {
  const response = fetchWithRetry_(
    'https://api.telegram.org/bot' + (token || prop_('BOT_TOKEN')) + '/' + method,
    {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload || {}),
      muteHttpExceptions: true
    }
  );
  const body = JSON.parse(response.getContentText());
  if (!body.ok) console.error(method + ': ' + body.description);
  return body;
}

/** Google изредка не дозванивается до Telegram с первого раза, поэтому попыток три. */
function fetchWithRetry_(url, options) {
  for (let attempt = 1; ; attempt++) {
    try {
      return UrlFetchApp.fetch(url, options);
    } catch (err) {
      if (attempt === 3) throw new Error(hideToken_(err.message));
      Utilities.sleep(attempt * 1000);
    }
  }
}

// ---------- Настройка из меню таблицы ----------

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Бот')
    .addItem('Вставить токен', 'askToken')
    .addItem('Включить', 'connect')
    .addToUi();
}

/** Спрашивает токен, проверяет его в Telegram и сохраняет в свойства скрипта. */
function askToken() {
  const ui = SpreadsheetApp.getUi();
  const answer = ui.prompt('Токен бота', 'Вставьте токен из BotFather:', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return;

  const token = answer.getResponseText().trim();
  const me = telegram_('getMe', {}, token);
  if (!me.ok) {
    ui.alert('Telegram не принял токен. Скопируйте его из BotFather целиком и попробуйте ещё раз.');
    return;
  }
  PropertiesService.getScriptProperties().setProperty('BOT_TOKEN', token);
  ui.alert('Готово: токен бота @' + me.result.username + ' сохранён.');
}

/**
 * Подключает вебхук. Адрес веб-приложения (…/exec) берётся из свойства
 * WEBAPP_URL, ключ создаётся сам и отсекает чужие запросы.
 */
function connect() {
  const props = PropertiesService.getScriptProperties();
  const url = prop_('WEBAPP_URL');
  if (!prop_('BOT_TOKEN') || !url) throw new Error('Сначала нужны BOT_TOKEN и WEBAPP_URL.');
  if (!prop_('WEBHOOK_KEY')) {
    props.setProperty('WEBHOOK_KEY', Utilities.getUuid().replace(/-/g, ''));
  }
  sheet_();
  const result = telegram_('setWebhook', {
    url: url + '?key=' + prop_('WEBHOOK_KEY'),
    allowed_updates: ['message', 'edited_message'],
    max_connections: 5
  });
  if (!result.ok) throw new Error('Telegram не включил бота: ' + result.description);
  SpreadsheetApp.getActiveSpreadsheet().toast('Бот включён');
}

/** Состояние вебхука для журнала. Ключ из адреса вырезан. */
function status() {
  const info = telegram_('getWebhookInfo').result || {};
  info.url = String(info.url || '').split('?')[0];
  console.log(JSON.stringify(info));
}

function logError_(err) {
  console.error(hideToken_((err && err.stack) || err));
}

/** Токен входит в адрес запроса к Telegram, а адрес попадает в текст ошибки. */
function hideToken_(text) {
  return String(text).replace(/bot\d+:[\w-]+/g, 'bot***');
}

function prop_(name) {
  return PropertiesService.getScriptProperties().getProperty(name);
}
