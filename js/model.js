// Данные задания и весь расчёт. Здесь нет DOM: эти функции проверяют тесты.

export const MONTHS = {
  jun: { name: 'Июнь', when: 'в июне', warm: 92, hot: 9 },
  jul: { name: 'Июль', when: 'в июле', warm: 127, hot: 14 },
  aug: { name: 'Август', when: 'в августе', warm: 176, hot: 18 }
};

export const LAUNCH = { average: 420, record: 690, hotRecord: 86, days: 2 };

export const EVENING = { share: 0.64, from: 18.5, to: 22.5 };

export const CONTRACTOR = {
  staff: 12,
  perShift: 9.2,
  calls: 96,
  messages: 118,
  phoneMinutes: 128,
  activeHours: 6.2,
  medianMinutes: 8 * 60 + 40,
  within15min: 6,
  within3h: 34,
  autoOnly: 65
};

export const FUNNEL = {
  warm: { name: 'Тёплые контакты', steps: [100, 64, 18, 7] },
  hot: { name: 'Горячие заявки', steps: [100, 82, 61, 43] }
};

export const PLAN = {
  hoursPerDay: 48, // полезной работы в день при текущем (августовском) потоке
  hoursPerShift: 7, // полезных часов одного менеджера за смену
  shiftsPerWeek: 5, // график 5/2
  maxShiftsPerWeek: 6,
  reserve: 0.2 // отпуска, болезни, пики: наше допущение
};

/** Округление вверх, которое не спотыкается о хвосты вида 12.000000000000002. */
export const ceil = (value) => Math.ceil(value - 1e-9);

/** Часы работы для заданного числа контактов. Опора: 48 часов на 176 контактов августа. */
export const hoursFor = (contacts) => (PLAN.hoursPerDay * contacts) / MONTHS.aug.warm;

export const managersFor = (hours) => ceil(hours / PLAN.hoursPerShift);

/** Сколько людей держать в штате, чтобы закрывать `hours` часов каждый день недели. */
export function staffFor(hours, { shifts = PLAN.shiftsPerWeek, reserve = 0 } = {}) {
  const exact = ((hours * 7) / (shifts * PLAN.hoursPerShift)) * (1 + reserve);
  return { exact, people: ceil(exact) };
}

/** Нагрузка на человека и статус для сценария «менеджеров в смене». */
export function shiftLoad(hours, managers) {
  const capacity = managers * PLAN.hoursPerShift;
  const load = hours / capacity;
  const needed = managersFor(hours);
  const status = load > 1 ? 'deficit' : load >= 0.85 ? 'balance' : 'reserve';
  return {
    capacity,
    load,
    needed,
    status,
    hoursPerPerson: hours / managers,
    missing: Math.max(0, needed - managers),
    spareHours: capacity - hours
  };
}

/** Контактов в час вечером и в остальное время суток. */
export function density(warmPerDay) {
  const eveningHours = EVENING.to - EVENING.from;
  return {
    evening: (warmPerDay * EVENING.share) / eveningHours,
    rest: (warmPerDay * (1 - EVENING.share)) / (24 - eveningHours)
  };
}

const plural = new Intl.PluralRules('ru-RU');
export function word(n, one, few, many) {
  return { one, few, many, other: few }[plural.select(n)];
}

export const num = (value, digits = 0) =>
  new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value);
