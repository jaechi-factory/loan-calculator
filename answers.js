// 일곱 질문의 답을 읽고 검사하고, 답이 다 모이면 calc.js로 결과를 계산하는 부분. 화면은 app.js예요.
import { DEBT_RULES, DEFAULTS, annualDebt, calculate, calculateCases, dsrText, readMan, roundMan, toWon } from './calc.js';

// 답은 칸에 넣은 글자 그대로 기억해요. opened는 지금까지 열린 마지막 질문(0~6)이에요.
export const blankAnswers = () => ({ price: '', deposit: '', income: '', spouse: null, spouseIncome: '', debt: null, debts: [], rate: '', loan: '', opened: 0 });
const TEXTS = ['price', 'deposit', 'income', 'spouseIncome', 'rate', 'loan'];

// 받침에 맞는 조사: josa('한도', '을', '를') → '한도를'
export function josa(word, withFinal, without) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code % 28 ? withFinal : without);
}
// 원 단위 금액 → '8억 167만 원'. 금액 안에서는 줄이 바뀌지 않아요.
export const money = (amount) => readMan(roundMan(amount)).replaceAll(' ', '\u00a0');

/* ── 칸 읽기: 빈칸이면 { empty }, 틀리면 { error }, 맞으면 { value } ── */
const HUNDRED_EOK = 1000000; // 만 원 단위. 이보다 크면 원 단위로 넣은 것으로 봐요
export function readMoney(text, example, tooBig = HUNDRED_EOK) {
  const digits = text.replace(/[,\s]/g, '');
  if (digits === '') return { empty: true };
  if (!/^\d+$/.test(digits)) return { error: `숫자만 넣어 주세요. ${example}` };
  if (Number(digits) >= tooBig) return { error: `만 원 단위로 넣어 주세요. ${example}` };
  return { value: toWon(Number(digits)) };
}
export function readRate(text) {
  const digits = text.trim(); // 쉼표는 지우지 않아요. '4,5'를 45로 읽지 않게
  if (digits === '') return { empty: true };
  if (!/^\d+(\.\d*)?$/.test(digits)) return { error: '숫자만 넣어 주세요. 연 4.5%면 4.5예요.' }; // '4.'은 넣는 중으로 봐요
  if (Number(digits) > 50) return { error: '0에서 50 사이로 넣어 주세요.' };
  return { value: Number((Number(digits) / 100).toPrecision(15)) };
}
function readTerm(text) {
  if (text.trim() === '') return { empty: true };
  if (!/^\d{1,9}(\.\d*)?$/.test(text.trim())) return { error: '숫자만 넣어 주세요. 5년이면 5예요.' };
  return Number(text) > 0 ? { value: Number(text) } : { error: '0보다 크게 넣어 주세요.' };
}
function readMonths(text) {
  if (text.trim() === '') return { empty: true };
  return /^\d{1,9}$/.test(text.trim()) ? { value: Number(text) } : { error: '숫자만 넣어 주세요. 30개월이면 30이에요.' };
}

/* ── 빚 ── */
// 넣는 값의 이름은 calc.js의 DEBT_RULES와 같아요.
export const DEBT_FIELDS = {
  balance: { label: '남은 금액', suffix: '만 원', read: (text) => readMoney(text, '5,000만 원이면 5000이에요.') },
  limit: { label: '한도', suffix: '만 원', read: (text) => readMoney(text, '5,000만 원이면 5000이에요.') },
  rate: { label: '연 금리', suffix: '%', read: readRate },
  termYears: { label: '약정 만기', suffix: '년', read: readTerm },
  // 매달 50만 원을 원 단위로 넣으면 500000이라 100억 원 기준으로는 못 걸러요. 매달 1억 원부터 원 단위로 봐요.
  monthlyPayment: { label: '매달 갚는 돈', suffix: '만 원', read: (text) => readMoney(text, '50만 원이면 50이에요.', 10000) },
  monthsLeft: { label: '남은 개월 수', suffix: '개월', read: readMonths },
  annualPayment: { label: '1년에 갚는 원금과 이자', suffix: '만 원', read: (text) => readMoney(text, '600만 원이면 600이에요.') },
};
export const debtFields = (type) => Object.keys(DEBT_RULES[type]);
// 빚 한 건 { who, type, texts } → calc.js에 넣는 모양. 빈칸이나 틀린 값이 있으면 null이에요.
export function readDebt({ type, texts }) {
  const read = debtFields(type).map((field) => [field, DEBT_FIELDS[field].read(texts[field] ?? '').value]);
  return read.some(([, value]) => value === undefined) ? null : { type, ...Object.fromEntries(read) };
}
export const debtYearly = (debt) => annualDebt(readDebt(debt));

/* ── 검사와 계산 ── */
const LENDERS = { bank: '1금융', nonbank: '2금융' };
const nameOf = ({ sector, years }) => `${LENDERS[sector]} ${years}년`;

// 답 → 칸마다 읽은 값(fields), 열린 질문(opened), 보여 줄 수 있는 결과. 필요한 답이 하나라도 없거나 틀리면 그 결과는 null이에요.
export function evaluate(answers) {
  const fields = {
    price: readMoney(answers.price, '10억 원이면 100000이에요.'),
    deposit: readMoney(answers.deposit, '1억 원이면 10000이에요.'),
    income: readMoney(answers.income, '6,000만 원이면 6000이에요.'),
    spouseIncome: readMoney(answers.spouseIncome, '4,000만 원이면 4000이에요.'),
    rate: readRate(answers.rate),
    loan: readMoney(answers.loan, '6억 원이면 60000이에요.'),
  };
  if (fields.price.value === 0) fields.price = { error: '분양가는 0보다 크게 넣어 주세요.' };
  if (fields.deposit.value > fields.price.value) fields.deposit = { error: `계약금이 분양가 ${money(fields.price.value)}보다 커요. 낸 계약금을 다시 확인해 주세요.` };
  if (fields.loan.value === 0) fields.loan = { error: '1만 원 이상 넣어 주세요.' };

  const has = (field) => fields[field].value !== undefined;
  const couple = answers.spouse === 'yes';
  const debts = answers.debt === 'yes' ? answers.debts.filter(({ who }) => who === 'me' || couple) : [];
  const answered = [
    has('price'),
    has('price') && has('deposit'),
    has('income'),
    answers.spouse === 'no' || (couple && has('spouseIncome')),
    answers.debt === 'no' || (answers.debt === 'yes' && (debts.length > 0 || answers.opened > 4)), // 지나온 뒤 빚을 모두 빼면 빚 없음으로 계산
    has('rate'),
  ];
  const ready = answered.every(Boolean);
  const income = (fields.income.value ?? 0) + (couple ? fields.spouseIncome.value ?? 0 : 0);
  const next = answered.indexOf(false);
  // 한 번 열린 질문은 앞 답을 지워도 닫지 않아요. 연소득이 0원이면 대출받을 돈은 아직 묻지 않아요.
  const opened = Math.max(answers.opened, next < 0 ? (income > 0 ? 6 : 5) : next);
  const remaining = answered[1] ? fields.price.value - fields.deposit.value : null;
  const state = { fields, opened, remaining, noIncome: ready && income === 0, max: null, loan: null };
  if (!ready || income === 0) return state;

  const rate = fields.rate.value;
  const principal = fields.loan.value;
  const cases = calculateCases({ principal, rate, income, debts: debts.map(readDebt), remaining }).map((one) => ({ ...one, name: nameOf(one) }));
  state.max = {
    cases,
    range: range(cases.map(({ max }) => max)),
    top: cases.reduce((best, one) => (one.max > best.max ? one : best)),
    // 빚 때문에 줄어든 돈
    less: cases.map(({ withoutDebts, max }) => withoutDebts - max).filter((gap) => gap > 0),
  };
  if (principal === undefined) return state;

  state.loan = {
    principal,
    own: Math.max(0, remaining - principal),
    blocked: cases.filter(({ max }) => principal > max).map(({ name }) => name),
    terms: [30, 40].map((years) => {
      const [bank, nonbank] = ['bank', 'nonbank'].map((sector) => cases.find((one) => one.sector === sector && one.years === years));
      return {
        years,
        dsr: nonbank.withinLimit ? dsrText(bank, 40) : dsrText(nonbank, 50),
        bank: principal <= bank.max,
        nonbank: principal <= nonbank.max,
        ...calculate({ ...DEFAULTS, principal, rate, months: years * 12 }).result,
      };
    }),
  };
  state.loan.allBlocked = state.loan.blocked.length === cases.length;
  return state;
}

// 가장 작은 금액~가장 큰 금액. 화면에 같은 금액으로 보이면 하나만 써요.
export function range(amounts) {
  const [from, to] = [Math.min(...amounts), Math.max(...amounts)].map(money);
  return from === to ? to : `${from.replace(/\u00a0?원$/, '')}~${to}`;
}

/* ── 브라우저 기억 ── */
// 깨졌거나, 모양이 다르거나(옛 판이 남긴 값), 틀린 빚이 있으면 null이에요. 칸의 글자는 화면이 다시 검사해요.
export function restore(text) {
  try {
    const saved = JSON.parse(text);
    const answers = blankAnswers();
    for (const field of TEXTS) {
      if (typeof saved[field] !== 'string') return null;
      answers[field] = saved[field];
    }
    for (const field of ['spouse', 'debt']) {
      if (![null, 'no', 'yes'].includes(saved[field])) return null;
      answers[field] = saved[field];
    }
    answers.debts = saved.debts.map(({ who, type, texts }) => ({ who, type, texts: Object.fromEntries(debtFields(type).map((field) => [field, String(texts[field])])) }));
    if (!answers.debts.every((debt) => Object.hasOwn(DEBT_RULES, debt.type) && ['me', 'spouse'].includes(debt.who) && readDebt(debt))) return null;
    if (!Number.isInteger(saved.opened) || saved.opened < 0 || saved.opened > 6) return null;
    answers.opened = saved.opened;
    return answers;
  } catch {
    return null;
  }
}
