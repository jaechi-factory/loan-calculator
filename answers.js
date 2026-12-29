// 네 카드의 답을 읽고 검사하고, 답이 다 모이면 calc.js로 결과를 계산하는 부분. 화면은 app.js예요.
import { DEBT_RULES, DEFAULTS, annualDebt, calculate, calculateCases, dsrText, readMan, roundMan, toWon } from './calc.js';

// 입주자모집공고(2023년 12월 1일)의 타입·층 구간별 분양가(만 원). 발코니 확장비와 옵션은 들어 있지 않아요.
const FLOORS = ['2층', '3~4층', '5~10층', '11~20층', '21~30층', '31~35층'];
const row = (prices, floors = FLOORS) => Object.fromEntries(prices.map((price, i) => [floors[i], price]));
export const PRICES = {
  '59A': row([93390, 97410, 99420, 100430, 101930, 103440]),
  '59B': row([94280, 98340, 100360, 101380, 102900, 104420]),
  '59C': row([94160, 98210, 100240, 101250, 102770, 104290]),
  73: row([108390, 114190, 116540, 117720, 118300, 120050], [...FLOORS.slice(0, 5), '31~32층']),
  78: row([116120, 122320, 124850, 126110, 126730], [...FLOORS.slice(0, 4), '21~29층']),
  84: row([127710]),
};
// 타입별 시세(만 원)로 보는 최근 실거래가와 거래한 달. 2층 거래는 값이 크게 낮아서 쓰지 않아요. from은 거래를 찾지 못해 대신 본 타입이에요.
const MARKET = {
  '59A': { price: 171905, month: '2026년 4월' },
  '59B': { price: 155000, month: '2026년 2월' },
  '59C': { price: 155000, month: '2026년 2월', from: '59B' },
  73: { price: 208067, month: '2026년 4월' },
  78: { price: 203000, month: '2026년 2월' },
  84: { price: 216000, month: '2026년 4월' },
};
// 타입 → 시세와 그 70%(만 원 아래 버림), 원 단위
export function marketOf(type) {
  const deal = MARKET[type];
  return { type, ...deal, price: toWon(deal.price), limit: toWon(Math.floor((deal.price * 7) / 10)) };
}
export const listPrice = ({ type, floor }) => PRICES[type][floor];

export const RATE = '4.5'; // 예상금리의 처음 값(%)
// 답은 칸에 넣은 글자 그대로 기억해요. opened는 지금까지 열린 마지막 카드(0 집 정보, 1 소득, 2 기존 대출, 3 주택 담보 대출)예요.
export const blankAnswers = () => ({ type: '59A', floor: null, price: '', deposit: '', income: '', spouse: null, spouseIncome: '', debt: null, debts: [], rate: RATE, loan: '', opened: 0 });
const TEXTS = ['price', 'deposit', 'income', 'spouseIncome', 'rate', 'loan'];

// 받침에 맞는 조사: josa('한도', '을', '를') → '한도를'
export function josa(word, withFinal, without) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code % 28 ? withFinal : without);
}
// 원 단위 금액 → '1억 2,345만 원'. 금액 안에서는 줄이 바뀌지 않아요.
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

/* ── 기존 대출 ── */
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
// 사람들이 부르는 대출 이름 → 계산 방식. 신용대출만 갚는 방식에 따라 둘로 나뉘어요.
export const DEBT_NAMES = {
  신용대출: ['creditBullet', 'creditInstallment'],
  마이너스통장: ['overdraft'],
  전세자금대출: ['interestOnly'],
  예적금담보대출: ['interestOnly'],
  보험약관대출: ['interestOnly'],
  '자동차 할부·리스': ['monthly'],
  학자금대출: ['monthly'],
  '다른 주택담보대출': ['monthly'],
  '카드론·그 밖의 대출': ['other'],
};
// 저장된 이름이 계산 방식과 맞으면 그대로, 없으면 하나뿐인 이름. 10판까지 넣은 대출처럼 어느 이름인지 모르면 null이에요.
function nameOfDebt({ name, type }) {
  const names = Object.keys(DEBT_NAMES).filter((one) => DEBT_NAMES[one].includes(type));
  return names.includes(name) ? name : names.length === 1 ? names[0] : null;
}
// 대출 한 건 { who, name, type, texts } → calc.js에 넣는 모양. 빈칸이나 틀린 값이 있으면 null이에요.
export function readDebt({ type, texts }) {
  const read = debtFields(type).map((field) => [field, DEBT_FIELDS[field].read(texts[field] ?? '').value]);
  return read.some(([, value]) => value === undefined) ? null : { type, ...Object.fromEntries(read) };
}
export const debtYearly = (debt) => annualDebt(readDebt(debt));

/* ── 검사와 계산 ── */
const LENDERS = { bank: '1금융', nonbank: '2금융' };
const nameOf = ({ sector, years }) => `${LENDERS[sector]} ${years}년`;

// 답 → 칸마다 읽은 값(fields), 열린 카드에서 더 답할 것(missing), 보여 줄 수 있는 결과. 필요한 답이 하나라도 없거나 틀리면 그 결과는 null이에요.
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
  const need = (field, message) => (has(field) ? {} : { [field]: fields[field].error ?? message });
  // 카드마다 아직 답하지 않았거나 틀린 것과 그 안내. 층은 분양가를 채우려고 묻는 것이라, 분양가가 있으면 없어도 돼요.
  const missing = [
    {
      ...(!fields.price.empty || answers.floor ? need('price', '분양가를 넣어 주세요.') : { floor: '층을 골라 주세요.' }),
      ...need('deposit', '낸 계약금을 넣어 주세요.'),
    },
    {
      ...need('income', '내 연소득을 넣어 주세요. 소득이 없으면 0을 넣어 주세요.'),
      ...(answers.spouse === null && { spouse: '배우자가 있는지 골라 주세요.' }),
      ...(couple && need('spouseIncome', '배우자 연소득을 넣어 주세요. 소득이 없으면 0을 넣어 주세요.')),
    },
    {
      ...(answers.debt === null && { debt: '갚고 있는 대출이 있는지 골라 주세요.' }),
      // 이 카드를 지나온 뒤 대출을 모두 빼면 대출이 없는 것으로 계산해요
      ...(answers.debt === 'yes' && !debts.length && answers.opened < 3 && { debts: '갚고 있는 대출을 넣어 주세요. 없으면 없어요를 골라 주세요.' }),
    },
    need('rate'),
  ];
  const ready = answers.opened === 3 && missing.every((card) => !Object.keys(card).length);
  const income = (fields.income.value ?? 0) + (couple ? fields.spouseIncome.value ?? 0 : 0);
  const remaining = has('price') && has('deposit') ? fields.price.value - fields.deposit.value : null;
  const market = marketOf(answers.type);
  // 최대 빌릴 수 있는 돈의 천장: 앞으로 내야 할 돈과 시세의 70% 가운데 작은 금액
  const ceiling = market.limit < remaining ? { name: '시세의 70%', amount: market.limit } : { name: '앞으로 내야 할 돈', amount: remaining };
  const open = Object.assign({}, ...missing.slice(0, answers.opened + 1));
  const turn = Object.keys(open)[0] ?? (ready && income > 0 && !has('loan') ? 'loan' : null); // 지금 답할 차례인 질문 하나
  const state = { fields, missing: open, turn, remaining, market, ceiling, noIncome: ready && income === 0, max: null, loan: null };
  if (!ready || income === 0) return state;

  const rate = fields.rate.value;
  const principal = fields.loan.value;
  const cases = calculateCases({ principal, rate, income, debts: debts.map(readDebt), ceiling: ceiling.amount }).map((one) => ({ ...one, name: nameOf(one) }));
  state.max = {
    cases,
    range: range(cases.map(({ max }) => max)),
    top: cases.reduce((best, one) => (one.max > best.max ? one : best)),
    // 기존 대출 때문에 줄어든 돈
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
const CARD_OF_QUESTION = [0, 0, 1, 1, 2, 3, 3]; // 구현 5판은 열린 질문(0~6)을 남겼어요
// 깨졌거나, 모양이 다르거나(4판까지 남긴 값), 틀린 대출이 있으면 null이에요. 칸의 글자는 화면이 다시 검사해요.
export function restore(text) {
  try {
    let saved = JSON.parse(text);
    if (!('type' in saved)) saved = { ...saved, type: null, opened: CARD_OF_QUESTION[saved.opened] }; // 5판의 답은 살려요
    if ([null, 'direct'].includes(saved.type)) saved = { ...saved, type: blankAnswers().type, floor: null, price: '' }; // 9판까지는 타입을 비워 두거나 분양가를 직접 넣을 수 있었어요
    const answers = blankAnswers();
    for (const field of TEXTS) {
      if (typeof saved[field] !== 'string') return null;
      answers[field] = saved[field];
    }
    for (const field of ['spouse', 'debt']) {
      if (![null, 'no', 'yes'].includes(saved[field])) return null;
      answers[field] = saved[field];
    }
    if (!Object.hasOwn(PRICES, saved.type)) return null;
    if (saved.floor !== null && !Object.hasOwn(PRICES[saved.type], saved.floor)) return null;
    Object.assign(answers, { type: saved.type, floor: saved.floor });
    answers.rate ||= RATE;
    answers.debts = saved.debts.map(({ who, name, type, texts }) => ({ who, name: nameOfDebt({ name, type }), type, texts: Object.fromEntries(debtFields(type).map((field) => [field, String(texts[field])])) }));
    if (!answers.debts.every((debt) => Object.hasOwn(DEBT_RULES, debt.type) && ['me', 'spouse'].includes(debt.who) && readDebt(debt))) return null;
    if (!Number.isInteger(saved.opened) || saved.opened < 0 || saved.opened > 3) return null;
    answers.opened = saved.opened;
    return answers;
  } catch {
    return null;
  }
}
