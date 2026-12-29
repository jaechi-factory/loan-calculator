// 주택담보대출 계산. 금액은 원 단위 정수, 비율은 소수(5% = 0.05), 달은 첫 납입 달을 1로 센 번호예요.

// 사람마다 다른 세 값은 비워 둬요. 비어 있으면 계산하지 않고 empty로 알려요.
export const DEFAULTS = {
  principal: null,
  rate: null,
  months: null,
  graceMonths: 0,
  startMonth: '2027-04',
  feeRate: 0,
  feeMonths: 36,
};

// 곱셈·나눗셈에서 생기는 아주 작은 오차 때문에 0.5 경계가 뒤집히지 않게, 엑셀처럼 유효숫자 15자리로 맞춘 뒤 반올림해요.
const round = (x) => Math.round(Number(x.toPrecision(15)));

/* 만 원 단위. 계산은 모두 원 단위로 하고, 넣을 때와 보여 줄 때만 여기서 바꿔요. */
export const toWon = (man) => Number((man * 10000).toPrecision(15));
export const roundMan = (amount) => Math.sign(amount) * Math.round(Math.abs(amount) / 10000) + 0; // + 0: -0을 0으로
export const floorMan = (amount) => Math.floor(amount / 10000); // 가장 큰 대출 금액용
// 12345 → '1억 2,345만 원'
export function readMan(man) {
  const abs = Math.abs(man);
  const parts = [[Math.floor(abs / 10000), '억'], [abs % 10000, '만']].filter(([n]) => n).map(([n, unit]) => n.toLocaleString('ko-KR') + unit);
  return (man < 0 ? '−' : '') + (parts.join(' ') || '0') + (parts.length ? ' 원' : '원');
}

// DSR은 소수 첫째 자리까지. 기준을 넘는데 기준과 같아 보이면 둘째 자리까지 쓰고 그 아래는 올려요(40.0016% → 40.01%).
export function dsrText({ dsr, withinLimit }, limitPercent) {
  const percent = Number((dsr * 100).toPrecision(12));
  const text = percent.toFixed(1);
  return (!withinLimit && Number(text) <= limitPercent ? (Math.ceil(Number((percent * 100).toPrecision(12))) / 100).toFixed(2) : text) + '%';
}

const won = { ok: (v) => Number.isSafeInteger(v) && v >= 0, message: '0원 이상을 원 단위 정수로 넣어 주세요.' };
const percent = { ok: (v) => Number.isFinite(v) && v >= 0 && v <= 0.5, message: '0%~50%로 넣어 주세요.' };
const monthCount = (min, max) => ({
  ok: (v) => Number.isInteger(v) && v >= min && v <= max,
  message: `${min}~${max}개월을 정수로 넣어 주세요.`,
});

export const LOAN_RULES = {
  principal: won,
  rate: percent,
  months: monthCount(1, 480),
  graceMonths: monthCount(0, 479),
  startMonth: {
    ok: (v) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) && v >= '2000-01' && v <= '2100-12',
    message: '2000년 1월~2100년 12월을 2027-04처럼 넣어 주세요.',
  },
  feeRate: percent,
  feeMonths: monthCount(0, 480),
};

const check = (rules, input) =>
  Object.entries(rules)
    .filter(([field, rule]) => !rule.ok(input[field]))
    .map(([field, rule]) => ({ field, value: input[field], message: rule.message }));

const EMPTY_FIELDS = Object.keys(DEFAULTS).filter((field) => DEFAULTS[field] === null);
const emptyFields = (loan) => EMPTY_FIELDS.filter((field) => loan[field] == null);
// 비어 있는 것은 틀린 것이 아니라서 errors에 넣지 않아요.
const checkLoan = (loan) => check(LOAN_RULES, loan).filter(({ field, value }) => value != null || !EMPTY_FIELDS.includes(field));

export const CHANGE_RULES = { rate: percent, extra: won };

// 쓸 수 있는 변경만 달 번호로 찾게 담고, 뺀 변경은 이유와 함께 돌려줘요.
function readChanges(changes, months) {
  const byMonth = { rate: new Map(), extra: new Map() };
  const errors = [];
  changes.forEach((change, index) => {
    const { month, type, value } = change;
    const add = (field, message) => errors.push({ field: `changes[${index}].${field}`, value: change[field], message });
    if (!Object.hasOwn(CHANGE_RULES, type)) return add('type', '금리 변경(rate)이나 중도상환(extra)만 넣을 수 있어요.');
    if (!Number.isInteger(month) || month < 1) return add('month', '1 이상의 달 번호를 정수로 넣어 주세요.');
    if (month > months) return add('month', `만기(${months}개월) 뒤의 달이라 계산에서 뺐어요.`);
    const rule = CHANGE_RULES[type];
    if (!rule.ok(value)) return add('value', rule.message);
    if (byMonth[type].has(month)) return add('month', '같은 달에 같은 종류의 변경이 이미 있어서 계산에서 뺐어요.');
    byMonth[type].set(month, change);
  });
  return { byMonth, errors };
}

function addMonths(startMonth, count) {
  const total = Number(startMonth.slice(0, 4)) * 12 + Number(startMonth.slice(5)) - 1 + count;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

// 남은 대출을 남은 달 동안 똑같이 나눠 갚는 금액 (엑셀 PMT)
const levelPayment = (balance, monthlyRate, left) => (balance * monthlyRate) / -Math.expm1(-left * Math.log1p(monthlyRate));

function schedule(loan, byMonth, method) {
  const { months, graceMonths, feeRate, feeMonths } = loan;
  const rows = [];
  let opening = loan.principal;
  let rate = loan.rate;
  for (let month = 1; month <= months; month++) {
    const rateChange = byMonth.rate.get(month);
    const extraChange = byMonth.extra.get(month);
    if (rateChange) rate = rateChange.value;
    const left = months - month + 1;
    const last = month === months;
    const grace = month <= graceMonths && !last;
    const interest = round((opening * rate) / 12);

    let principal;
    let payment; // 정기 납입액 = 정기 원금 + 이자
    if (method === 'equalPrincipal') {
      principal = last ? opening : grace ? 0 : Math.min(opening, round(opening / left));
      payment = principal + interest;
    } else {
      if (opening === 0) payment = 0;
      else if (last) payment = opening + interest;
      else if (grace) payment = interest;
      else if (rate === 0) payment = Math.min(opening, round(opening / left));
      else payment = round(levelPayment(opening, rate / 12, left));
      principal = Math.min(opening, Math.max(0, payment - interest));
    }

    const extra = Math.min(extraChange?.value ?? 0, opening - principal);
    const fee = month <= feeMonths ? round(extra * feeRate) : 0;
    const closing = opening - principal - extra;
    const status = [];
    if (grace) status.push('거치');
    if (rateChange) status.push('금리 변경');
    if (extra > 0) status.push('추가상환');
    if (closing === 0 && opening > 0) status.push('완납');

    rows.push({
      month,
      date: addMonths(loan.startMonth, month - 1),
      opening,
      rate,
      payment,
      principal,
      interest,
      extra,
      fee,
      total: payment + extra + fee,
      closing,
      status,
      memos: [rateChange?.memo, extraChange?.memo].filter(Boolean),
    });
    opening = closing;
  }
  return rows;
}

function summarize(rows) {
  const sum = (key) => rows.reduce((total, row) => total + row[key], 0);
  const payoff = rows.find((row) => row.closing === 0); // 마지막 달에 전부 갚으므로 늘 있어요
  return {
    principal: sum('principal'),
    extra: sum('extra'),
    interest: sum('interest'),
    fee: sum('fee'),
    total: sum('total'),
    firstPayment: rows[0].total,
    middlePayment: rows[Math.ceil(rows.length / 2) - 1].total,
    lastPayment: payoff.total,
    payoffMonth: payoff.month,
  };
}

/**
 * 두 방식의 달별 내역과 비교 요약.
 * changes: [{ month, type: 'rate' | 'extra', value, memo? }]
 * 빌리는 돈·처음 연 금리·만기 중 비어 있는 칸의 이름은 empty에 담기고, 하나라도 있으면 result가 null이에요.
 * 기본 조건이 틀려도 result가 null이고, 틀린 변경은 그것만 빼고 계산해요. 이유는 errors에 담겨요.
 */
export function calculate(loan, changes = []) {
  const empty = emptyFields(loan);
  const loanErrors = checkLoan(loan);
  const months = LOAN_RULES.months.ok(loan.months) ? loan.months : 480;
  const { byMonth, errors } = readChanges(changes, months);
  if (empty.length || loanErrors.length) return { empty, errors: [...loanErrors, ...errors], result: null };

  const result = {};
  for (const method of ['equalPrincipal', 'equalPayment']) {
    const rows = schedule(loan, byMonth, method);
    result[method] = { rows, summary: summarize(rows) };
  }
  result.difference = Object.fromEntries(
    Object.entries(result.equalPayment.summary).map(([key, value]) => [key, value - result.equalPrincipal.summary[key]]),
  );
  return { empty, errors, result };
}

// 기존 대출 종류별로 넣는 값과, 1년에 갚는 돈으로 잡히는 금액
const DEBTS = {
  // 신용대출, 만기에 한 번에 갚음
  creditBullet: { rules: { balance: won, rate: percent }, annual: ({ balance, rate }) => balance / 5 + balance * rate },
  // 신용대출, 매달 나눠 갚음. termYears는 약정 만기(년)
  creditInstallment: {
    rules: { balance: won, rate: percent, termYears: { ok: (v) => Number.isFinite(v) && v > 0, message: '0보다 큰 햇수로 넣어 주세요.' } },
    annual: ({ balance, rate, termYears }) => balance / Math.min(10, Math.max(5, termYears)) + balance * rate,
  },
  // 마이너스통장. 쓴 돈이 아니라 한도 전체가 잡혀요
  overdraft: { rules: { limit: won, rate: percent }, annual: ({ limit, rate }) => limit / 5 + limit * rate },
  // 전세자금대출, 예적금담보대출, 보험약관대출
  interestOnly: { rules: { balance: won, rate: percent }, annual: ({ balance, rate }) => balance * rate },
  // 매달 갚는 대출
  monthly: {
    rules: { monthlyPayment: won, monthsLeft: { ok: (v) => Number.isInteger(v) && v >= 0, message: '0개월 이상을 정수로 넣어 주세요.' } },
    annual: ({ monthlyPayment, monthsLeft }) => monthlyPayment * Math.min(12, monthsLeft),
  },
  // 그 밖의 대출
  other: { rules: { annualPayment: won }, annual: ({ annualPayment }) => annualPayment },
};
export const DEBT_RULES = Object.fromEntries(Object.entries(DEBTS).map(([type, { rules }]) => [type, rules]));

// 기존 대출 한 건으로 1년에 갚는 돈(원 단위 반올림). 값은 DEBT_RULES로 먼저 확인해요.
export const annualDebt = (debt) => round(DEBTS[debt.type].annual(debt));

const checkDebts = (debts) =>
  debts.flatMap((debt, index) => {
    const errors = Object.hasOwn(DEBTS, debt.type)
      ? check(DEBT_RULES[debt.type], debt)
      : [{ field: 'type', value: debt.type, message: '기존 대출 종류를 골라 주세요.' }];
    return errors.map((error) => ({ ...error, field: `debts[${index}].${error.field}` }));
  });

const DSR_LIMIT_PERCENT = { bank: 40, nonbank: 50 };
const optionalWon = { ok: (v) => v == null || won.ok(v), message: won.message };
export const INCOME_RULES = {
  ownIncome: optionalWon,
  spouseIncome: optionalWon,
  basis: { ok: (v) => v === 'individual' || v === 'couple', message: '개인(individual)이나 부부합산(couple)을 골라 주세요.' },
  sector: { ok: (v) => Object.hasOwn(DSR_LIMIT_PERCENT, v), message: '1금융(bank)이나 2금융(nonbank)을 골라 주세요.' },
};

/**
 * 대출 한도(DSR). 달별 변경 없이 기본 조건만으로 계산해요.
 * 1년에 갚는 돈은 나눠 갚기 시작한 뒤(거치기간이 끝난 뒤) 내는 원금과 이자의 1년 평균이에요.
 * income: { ownIncome, spouseIncome?, basis: 'individual' | 'couple', sector: 'bank' | 'nonbank' }
 * debts: [{ type, ...DEBT_RULES[type]의 값 }]
 * empty는 calculate와 같아요. 쓸 연소득이 0원이거나 비어 있으면 empty와 errors 없이 result가 null이에요.
 * 기존 대출이 하나라도 틀리면 한도가 실제보다 커 보이지 않게 계산하지 않아요.
 * methods에 든 방식마다 기존 대출까지 넣은 결과, 기존 대출이 없을 때의 결과(withoutDebts), 그 차이(dsrIncrease, maxPrincipalDecrease)를 돌려줘요.
 */
export function calculateLimit(loan, income, debts = [], methods = ['equalPrincipal', 'equalPayment']) {
  const empty = emptyFields(loan);
  const errors = [...checkLoan(loan), ...check(INCOME_RULES, income), ...checkDebts(debts)];
  if (empty.length || errors.length) return { empty, errors, result: null };

  const annualIncome = (income.ownIncome ?? 0) + (income.basis === 'couple' ? income.spouseIncome ?? 0 : 0);
  if (annualIncome === 0) return { empty, errors, result: null };

  const annualDebts = debts.reduce((total, debt) => total + annualDebt(debt), 0);
  const limitPercent = DSR_LIMIT_PERCENT[income.sector];
  // 거치기간이 만기보다 길어도 마지막 달에는 원금을 갚아요.
  const interestOnly = Math.min(loan.graceMonths, loan.months - 1);
  const repayMonths = loan.months - interestOnly;
  const monthlyRate = loan.rate / 12;
  const noChanges = { rate: new Map(), extra: new Map() };
  const repaid = (principal, method) =>
    schedule({ ...loan, principal }, noChanges, method)
      .slice(interestOnly)
      .reduce((total, row) => total + row.payment, 0);

  const limitWith = (other, total, method) => {
    // 나눗셈 오차로 경계가 뒤집히지 않게 (갚는 돈 ÷ 햇수 + 기존 대출) ÷ 연소득 ≤ 기준을 정수로 비교해요.
    const within = (sum) => (sum * 12 + other * repayMonths) * 100 <= limitPercent * annualIncome * repayMonths;
    // 1원을 빌릴 때 1년에 갚는 돈(달마다의 원 단위 반올림이 없는 식)
    const perWon = (12 / repayMonths) * (method === 'equalPrincipal' ? 1 + (monthlyRate * (repayMonths + 1)) / 2
      : monthlyRate === 0 ? 1 : levelPayment(1, monthlyRate, repayMonths) * repayMonths);
    const room = Math.max(0, (limitPercent * annualIncome) / 100 - other);
    const byFormula = Math.floor(Number((room / perWon).toPrecision(15)));
    // 갚는 돈은 원금보다 작을 수 없으므로 이자가 없을 때의 한도가 위쪽 끝이에요. 만 원 단위로 좁혀 가요.
    let low = 0;
    let high = Math.max(0, Math.floor(((limitPercent * annualIncome - other * 100) * repayMonths) / 12000000));
    // 답은 식으로 구한 값 바로 옆이라, 맞는지 확인하고 그 사이만 좁혀요. 벗어나면 처음부터 좁혀 가요.
    const near = floorMan(byFormula);
    if (near - 1 > low && within(repaid((near - 1) * 10000, method))) low = near - 1;
    if (near + 2 <= high && near + 2 > low && !within(repaid((near + 2) * 10000, method))) high = near + 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (within(repaid(middle * 10000, method))) low = middle;
      else high = middle - 1;
    }
    return {
      dsr: ((total * 12) / repayMonths + other) / annualIncome,
      withinLimit: within(total),
      maxPrincipal: low * 10000, // 화면에 쓰는 값
      maxPrincipalByFormula: byFormula, // 대조용. 반올림 때문에 일정표와 몇십 원 다를 수 있어요
      incomeMultiple: (low * 10000) / annualIncome,
    };
  };

  const result = { annualIncome, limitPercent, annualDebts };
  for (const method of methods) {
    const total = repaid(loan.principal, method);
    const withoutDebts = limitWith(0, total, method);
    const withDebts = annualDebts ? limitWith(annualDebts, total, method) : withoutDebts;
    result[method] = {
      annualRepayment: (total * 12) / repayMonths,
      ...withDebts,
      withoutDebts,
      dsrIncrease: withDebts.dsr - withoutDebts.dsr,
      maxPrincipalDecrease: withoutDebts.maxPrincipal - withDebts.maxPrincipal,
    };
  }
  return { empty, errors, result };
}

// 최대 빌릴 수 있는 돈을 보는 네 경우: 빌리는 곳 × 만기(년)
const CASES = [['bank', 30], ['bank', 40], ['nonbank', 30], ['nonbank', 40]];

/**
 * 네 경우마다 최대 빌릴 수 있는 돈과, principal을 빌릴 때의 DSR(원리금균등 기준).
 * income은 계산에 쓰는 연소득의 합(0보다 큼), ceiling은 이보다 더 빌리지 않는 금액이에요. 어느 경우도 ceiling을 넘지 않아요.
 * byIncome은 소득과 기존 대출만으로 따진 한도, withoutDebts는 기존 대출이 없을 때의 최대예요.
 */
export const calculateCases = ({ principal = 0, rate, income, debts, ceiling }) =>
  CASES.map(([sector, years]) => {
    const { equalPayment } = calculateLimit({ ...DEFAULTS, principal, rate, months: years * 12 }, { ownIncome: income, basis: 'individual', sector }, debts, ['equalPayment']).result;
    return {
      sector,
      years,
      dsr: equalPayment.dsr,
      withinLimit: equalPayment.withinLimit,
      byIncome: equalPayment.maxPrincipal,
      max: Math.min(equalPayment.maxPrincipal, ceiling),
      withoutDebts: Math.min(equalPayment.withoutDebts.maxPrincipal, ceiling),
    };
  });

// 달별 내역을 12달씩 묶어요: 그해에 낸 돈, 원금, 이자, 그해 말 남은 대출
export function byYear(rows) {
  const years = [];
  for (let i = 0; i < rows.length; i += 12) {
    const months = rows.slice(i, i + 12);
    const sum = (key) => months.reduce((total, row) => total + row[key], 0);
    years.push({ payment: sum('payment'), principal: sum('principal'), interest: sum('interest'), closing: months.at(-1).closing, months });
  }
  return years;
}
