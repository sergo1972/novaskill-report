import {
  FUNNEL, LAUNCH, MONTHS, PLAN,
  density, hoursFor, managersFor, num, shiftLoad, staffFor, word
} from './model.js';

const $ = (id) => document.getElementById(id);
const people = (n) => `${n} ${word(n, 'менеджер', 'менеджера', 'менеджеров')}`;
const lack = (n) => `${n} ${word(n, 'менеджера', 'менеджеров', 'менеджеров')}`;
/** «1 час», «1,5 часа», «15 часов». */
function hoursText(value, digits = 0) {
  const rounded = Number(value.toFixed(digits));
  const unit = Number.isInteger(rounded) ? word(rounded, 'час', 'часа', 'часов') : 'часа';
  return `${num(rounded, digits)} ${unit}`;
}
const percent = (value) => `${num(value * 100)} %`;
const signed = (value) => `${value >= 0 ? '+' : '−'}${num(Math.abs(value) * 100)} %`;

/** Сценарии дня. У каждого свой ползунок, чтобы шкала не растягивалась впустую. */
const DAYS = {
  usual: { min: 3, max: 14, managers: 7 },
  launch: { min: 8, max: 24, managers: 12 },
  record: { min: 10, max: 34, managers: 12 }
};

const state = { month: 'aug', funnel: 'warm', day: 'usual', reserve: 20 };

const STATUS = {
  deficit: { name: 'Дефицит', css: 'deficit', icon: 'M12 3 23 21H1zM12 9v6M12 18v.5' },
  balance: { name: 'Баланс', css: 'balance', icon: 'M3 12.5 9.5 19 21 6' },
  reserve: { name: 'Резерв', css: 'reserve-st', icon: 'M12 4v16M4 12h16' }
};

function press(group, name, value) {
  for (const button of document.querySelectorAll(`${group} [data-${name}]`)) {
    button.setAttribute('aria-pressed', String(button.dataset[name] === String(value)));
  }
}

// ---------- Поток ----------

function renderFlow() {
  const keys = Object.keys(MONTHS);
  const month = MONTHS[state.month];
  const before = MONTHS[keys[keys.indexOf(state.month) - 1]];
  const change = (field) => (before
    ? `${signed(month[field] / before[field] - 1)} к ${before.name.toLowerCase().replace(/.$/, '')}ю`
    : 'первый месяц отчёта');
  const hours = hoursFor(month.warm);

  const tiles = [
    ['Тёплые контакты в день', month.warm, change('warm')],
    ['Горячие заявки в день', month.hot, change('hot')],
    ['Контактов в час вечером', num(density(month.warm).evening), 'с 18:30 до 22:30'],
    ['Нужно менеджеров на смене', managersFor(hours), `${num(hours)} часов работы в день`]
  ];
  $('kpi').innerHTML = tiles
    .map(([name, value, hint]) => `<div><dt>${name}</dt><dd>${value}</dd><dd>${hint}</dd></div>`)
    .join('');

  for (const field of ['warm', 'hot']) {
    const max = Math.max(...keys.map((key) => MONTHS[key][field]));
    const box = $(`cols-${field}`);
    if (!box.children.length) {
      box.innerHTML = keys.map((key) => `<button type="button" data-month="${key}"
        aria-label="${MONTHS[key].name}: ${MONTHS[key][field]}"><b>${MONTHS[key][field]}</b>
        <i class="${field}" style="height:${(MONTHS[key][field] / max) * 62}%"></i><span>${MONTHS[key].name}</span></button>`).join('');
    }
  }
  press('body', 'month', state.month);

  const rows = [
    [`Обычный день ${month.when}`, month.warm, 'warm'],
    ['Запуск в среднем', LAUNCH.average, 'soft'],
    ['Рекорд', LAUNCH.record, 'soft']
  ];
  $('launch').innerHTML = rows.map(([name, value, css]) => `<div class="row"><span>${name}</span>
    <div class="track"><i class="${css}" style="width:${(value / LAUNCH.record) * 100}%"></i></div><b>${value}</b></div>`).join('');
  $('launch-note').textContent =
    `В день запуска контактов в ${num(LAUNCH.average / month.warm, 1)} раза больше обычного, пик обычно длится 2 дня. Горячих заявок бывает до ${LAUNCH.hotRecord} за день.`;
}

// ---------- Воронка ----------

const STEP_NAMES = ['Пришло', 'Начали диалог', 'Оформили заказ или внесли деньги', 'Полностью оплатили за 14 дней'];

function renderFunnel() {
  const month = MONTHS[state.month];
  const perDay = month[state.funnel];
  const { steps } = FUNNEL[state.funnel];
  press('#funnel-switch', 'funnel', state.funnel);

  $('funnel-rows').innerHTML = steps.map((value, i) => {
    const daily = (perDay * value) / 100;
    const row = `<div class="stage"><span class="name">${STEP_NAMES[i]}</span>
      <div class="fill"><i class="${state.funnel}" style="--v:${value / 100}"></i><b>${value}</b></div>
      <span class="day">${num(daily, daily < 10 ? 1 : 0)} в день</span></div>`;
    const lost = i < steps.length - 1 ? `<p class="lost">минус ${value - steps[i + 1]}</p>` : '';
    return row + lost;
  }).join('');

  const silent = (perDay * (100 - steps[1])) / 100;
  $('funnel-text').innerHTML = state.funnel === 'warm'
    ? `<b>Не начинают диалог 36 из 100 тёплых контактов</b>, ${month.when} это ${num(silent)} в день. Здесь и нужен быстрый ответ. Больше всего теряется дальше: из 64 начавших диалог до заказа не доходят 46.`
    : `<b>Горячим отвечать первыми.</b> Их в ${num(month.warm / month.hot)} раз меньше, чем тёплых, а оплачивают 43 из 100 против 7. При этом 18 из 100 остаются без диалога, ${month.when} это ${num(silent, 1)} заявки в день.`;
}

// ---------- Смена ----------

function dayFlow() {
  if (state.day === 'launch') return { contacts: LAUNCH.average, title: 'день запуска' };
  if (state.day === 'record') return { contacts: LAUNCH.record, title: 'рекордный день' };
  return { contacts: MONTHS[state.month].warm, title: `обычный день ${MONTHS[state.month].when}` };
}

function renderShift() {
  const day = DAYS[state.day];
  const n = day.managers;
  const { contacts } = dayFlow();
  const hours = hoursFor(contacts);
  const result = shiftLoad(hours, n);
  const status = STATUS[result.status];
  press('#day-switch', 'day', state.day);

  const range = $('managers');
  range.min = day.min;
  range.max = day.max;
  range.value = n;
  range.style.setProperty('--fill', `${((n - day.min) / (day.max - day.min)) * 100}%`);
  range.setAttribute('aria-valuetext', `${people(n)}, ${status.name.toLowerCase()}`);
  $('managers-out').textContent = n;
  $('minus').setAttribute('aria-disabled', String(n <= day.min));
  $('plus').setAttribute('aria-disabled', String(n >= day.max));

  $('result').className = `result ${status.css}`;
  $('status').innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${status.icon}"/></svg>${status.name}`;
  $('r-load').textContent = percent(result.load);
  $('r-hours').textContent = `${num(result.hoursPerPerson, 1)}\u00a0из\u00a0${PLAN.hoursPerShift}`;
  $('r-contacts').textContent = num(contacts / n);

  const scale = day.max * PLAN.hoursPerShift;
  const need = (hours / scale) * 100;
  const have = (result.capacity / scale) * 100;
  const box = $('capacity');
  box.className = `capacity ${status.css}`;
  box.setAttribute('aria-label', `Смена даёт ${hoursText(result.capacity)}, поток требует ${num(hours)}`);
  box.innerHTML = `<div class="people" style="width:${have}%">${'<i></i>'.repeat(n)}</div>
    ${need > have ? `<div class="gap" style="left:${have}%;width:${need - have}%"></div>` : ''}
    <div class="need${need > 60 ? ' flip' : ''}" style="left:${need}%"><span>поток требует ${num(hours)} ч</span></div>
    <span class="cap">${people(n)} по 7 часов: ${result.capacity} ч</span>`;

  const spare = n - result.needed;
  $('shift-text').innerHTML = {
    deficit: `<b>Не хватает ${lack(result.missing)}.</b> Часть клиентов не получит ответа в тот же день.`,
    balance: `<b>Смена справляется</b>, свободно ${hoursText(result.spareHours, 1)} на всю команду. ${spare > 0
      ? `Если не выйдет ${spare} ${word(spare, 'человек', 'человека', 'человек')}, смена всё равно справится.`
      : 'Если кто-то заболеет, понадобится замена из резерва.'}`,
    reserve: `<b>Есть запас: ${hoursText(result.spareHours)}.</b> Для такого дня хватит ${lack(result.needed)}.`
  }[result.status];

  const flow = `Поток: ${contacts} ${word(contacts, 'контакт', 'контакта', 'контактов')} в день`;
  $('shift-note').textContent = state.day === 'usual'
    ? `${flow} ${MONTHS[state.month].when}. У подрядчика сейчас в среднем 9,2 менеджера в смене. Каждые 26 новых контактов в день добавляют одного человека.`
    : `${flow}. Часы пересчитаны пропорционально: 48 часов на 176 контактов августа.`;

  renderScenario();
}

/** Строка в окне рекомендации: что именно сейчас выбрано на странице. */
function renderScenario() {
  const n = DAYS[state.day].managers;
  const { contacts, title } = dayFlow();
  const { load, status } = shiftLoad(hoursFor(contacts), n);
  const staff = staffFor(PLAN.hoursPerDay, { reserve: state.reserve / 100 }).people;
  $('advice-scenario').innerHTML =
    `<b>Ваш сценарий:</b> ${title}, ${people(n)} на смене. Загрузка ${percent(load)}, ${STATUS[status].name.toLowerCase()}. Штат по потоку августа с резервом ${state.reserve} %: ${staff}.`;
}

// ---------- Штат ----------

function renderStaff() {
  const reserve = state.reserve / 100;
  const { exact, people: count } = staffFor(PLAN.hoursPerDay, { reserve });
  press('#reserve', 'reserve', state.reserve);
  $('staff-n').textContent = count;
  $('staff-top').textContent = count;
  $('staff-r').textContent = `${state.reserve} %`;
  $('staff-f').textContent = `9,6 × ${num(1 + reserve, 2)} = ${num(exact, 2)}`;
  renderScenario();
}

// ---------- События ----------

document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { month, funnel, day, reserve } = button.dataset;
  if (month) { state.month = month; renderFlow(); renderFunnel(); renderShift(); }
  if (funnel) { state.funnel = funnel; renderFunnel(); }
  if (day) { state.day = day; renderShift(); }
  if (reserve) { state.reserve = Number(reserve); renderStaff(); }
  if ('open' in button.dataset) $('advice').showModal();
});

function setManagers(value) {
  const day = DAYS[state.day];
  day.managers = Math.min(day.max, Math.max(day.min, value));
  renderShift();
}
$('managers').addEventListener('input', (event) => setManagers(Number(event.target.value)));
$('minus').addEventListener('click', () => setManagers(DAYS[state.day].managers - 1));
$('plus').addEventListener('click', () => setManagers(DAYS[state.day].managers + 1));

const advice = $('advice');
$('close-advice').addEventListener('click', () => advice.close());
$('to-plan').addEventListener('click', () => advice.close());
/** Окно закрывает только щелчок мимо него: и нажали, и отпустили снаружи. */
const outside = ({ clientX: x, clientY: y }) => {
  const box = advice.getBoundingClientRect();
  return x < box.left || x > box.right || y < box.top || y > box.bottom;
};
let pressedOutside = false;
advice.addEventListener('pointerdown', (event) => { pressedOutside = outside(event); });
advice.addEventListener('click', (event) => {
  if (event.target === advice && pressedOutside && outside(event)) advice.close();
});

renderFlow();
renderFunnel();
renderShift();
renderStaff();
