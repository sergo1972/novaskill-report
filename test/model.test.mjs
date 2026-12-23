import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACTOR, EVENING, FUNNEL, LAUNCH, MONTHS, PLAN,
  density, hoursFor, managersFor, shiftLoad, staffFor, word
} from '../js/model.js';

const near = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('обычный день: 48 часов это 7 менеджеров на смене', () => {
  near(PLAN.hoursPerDay / PLAN.hoursPerShift, 6.86);
  assert.equal(managersFor(48), 7);
});

test('штат: 10 при графике 5/2, 8 при шести сменах, 12 с резервом', () => {
  near(staffFor(48).exact, 9.6);
  assert.equal(staffFor(48).people, 10);
  assert.equal(staffFor(48, { shifts: 6 }).people, 8);
  near(staffFor(48, { reserve: 0.2 }).exact, 11.52);
  assert.equal(staffFor(48, { reserve: 0.2 }).people, 12);
});

test('12 человек получается при любом резерве от 15 до 25 %', () => {
  for (const reserve of [0.15, 0.2, 0.25]) assert.equal(staffFor(48, { reserve }).people, 12);
  assert.equal(staffFor(48, { reserve: 0.1 }).people, 11);
  assert.equal(staffFor(48, { reserve: 0.3 }).people, 13);
});

test('статусы смены в августе: 6 дефицит, 7 и 8 баланс, 9 резерв', () => {
  assert.deepEqual([6, 7, 8, 9].map((n) => shiftLoad(48, n).status), ['deficit', 'balance', 'balance', 'reserve']);
  assert.equal(shiftLoad(48, 6).missing, 1);
  near(shiftLoad(48, 7).load, 0.98, 0.001);
});

test('часы пропорциональны контактам', () => {
  assert.equal(hoursFor(MONTHS.aug.warm), 48);
  near(hoursFor(MONTHS.jun.warm), 25.1);
  near(hoursFor(MONTHS.jul.warm), 34.6);
  near(hoursFor(LAUNCH.average), 114.5);
  near(hoursFor(LAUNCH.record), 188.2);
  assert.equal(managersFor(hoursFor(LAUNCH.average)), 17);
  assert.equal(managersFor(hoursFor(LAUNCH.record)), 27);
});

test('у подрядчика часов больше, чем требует поток', () => {
  near(CONTRACTOR.perShift * CONTRACTOR.activeHours, 57);
  assert.ok(CONTRACTOR.perShift * CONTRACTOR.activeHours > PLAN.hoursPerDay);
});

test('вечером контакты идут почти в 9 раз плотнее', () => {
  const { evening, rest } = density(MONTHS.aug.warm);
  near(evening, 28.2);
  near(rest, 3.2);
  near(evening / rest, 8.9);
});

test('воронка убывает, горячая заявка платит в 6 раз чаще', () => {
  for (const { steps } of Object.values(FUNNEL)) {
    steps.slice(1).forEach((value, i) => assert.ok(value < steps[i]));
  }
  near(FUNNEL.hot.steps[3] / FUNNEL.warm.steps[3], 6.1);
});

test('цифры задания согласованы: 9,8 тёплого контакта на горячую заявку в августе', () => {
  near(MONTHS.aug.warm / MONTHS.aug.hot, 9.8);
});

test('план найма: цифры, которые стоят в тексте страницы', () => {
  const eveningPeople = (7 * PLAN.shiftsPerWeek) / 7; // 7 в штате дают 5 на каждый вечер
  assert.equal(eveningPeople, 5);
  near((eveningPeople * 60) / density(MONTHS.aug.warm).evening, 11, 0.5); // минут на вечерний контакт
  assert.ok(eveningPeople * PLAN.hoursPerShift > PLAN.hoursPerDay * EVENING.share); // часов на вечерний поток хватает

  const next = Math.round((MONTHS.aug.warm * MONTHS.aug.warm) / MONTHS.jul.warm); // ещё +39 %
  assert.equal(next, 244);
  assert.equal(staffFor(hoursFor(next), { reserve: 0.2 }).people, 16);

  assert.equal(staffFor(48, { shifts: PLAN.maxShiftsPerWeek, reserve: 0.2 }).people, 10);
  assert.equal(12 + CONTRACTOR.staff, 24);
  near(LAUNCH.hotRecord / 12, 7, 0.2);
});

test('склонения', () => {
  const people = (n) => word(n, 'менеджер', 'менеджера', 'менеджеров');
  assert.deepEqual([1, 2, 5, 12, 21, 24].map(people),
    ['менеджер', 'менеджера', 'менеджеров', 'менеджеров', 'менеджер', 'менеджера']);
});
