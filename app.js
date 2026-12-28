import { CHANGE_RULES, DEBT_RULES, INCOME_RULES, LOAN_RULES, annualDebt, calculate, calculateLimit, dsrText, floorMan, readMan, roundMan, toWon } from './calc.js';
import send from './send.js';
import { INITIAL, connect, pack, unpack, validId } from './storage.js';

const $ = (selector) => document.querySelector(selector);
const METHODS = { equalPrincipal: '원금균등', equalPayment: '원리금균등' };
const TYPES = { rate: '금리 변경', extra: '중도상환' };

/* ── 숫자와 글자 ── */
const comma = (n) => n.toLocaleString('ko-KR');
// 원 단위 금액을 보여 주는 말: 8억 167만 원
const money = (amount) => readMan(roundMan(amount));
// 두 금액의 차이는 눈에 보이는 만 원 단위 금액끼리 빼요. 그래야 화면의 숫자끼리 계산이 맞아요.
const manGap = (from, to) => roundMan(to) - roundMan(from);
const percentText = (rate) => String(Number((rate * 100).toPrecision(12)));
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// 받침에 맞는 조사: josa('만기', '이', '가') → '만기가'
function josa(word, withFinal, without) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const final = code >= 0 && code < 11172 ? code % 28 : 0; // %는 '퍼센트'로 읽어서 받침이 없어요
  return word + (final && !(withFinal === '으로' && final === 8) ? withFinal : without);
}
const monthNumber = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5)) - 1;
const monthValue = (n) => `${String(Math.floor(n / 12)).padStart(4, '0')}-${String((n % 12) + 1).padStart(2, '0')}`;
const readMonth = (ym) => `${Number(ym.slice(0, 4))}년 ${Number(ym.slice(5))}월`;
const nthMonth = (n) => readMonth(monthValue(monthNumber(values.startMonth) + n - 1));
const icon = (path, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const ICON = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  ok: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  warn: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
};

/* ── 입력값: 글자 ↔ 값 ── */
const KINDS = {
  man: {
    suffix: '만 원', mode: 'numeric', maxLength: 11,
    parse: (t) => (/^\d+$/.test(t.replace(/[,\s]/g, '')) ? toWon(Number(t.replace(/[,\s]/g, ''))) : NaN),
    format: (amount) => comma(roundMan(amount)), read: money,
  },
  percent: {
    suffix: '%', mode: 'decimal', maxLength: 10,
    parse: (t) => (/^(\d+\.?\d*|\.\d+)$/.test(t.trim()) ? Number((Number(t) / 100).toPrecision(15)) : NaN),
    format: percentText, read: (v) => percentText(v) + '%',
  },
  count: {
    suffix: '개월', mode: 'numeric', maxLength: 6,
    parse: (t) => (/^\d+$/.test(t.trim()) ? Number(t) : NaN),
    format: String, read: (v) => `${v}개월`,
  },
  years: {
    suffix: '년', mode: 'decimal', maxLength: 5,
    parse: (t) => (/^(\d+\.?\d*|\.\d+)$/.test(t.trim()) ? Number(t) : NaN),
    format: String,
  },
  month: { type: 'month', parse: (t) => t.trim(), format: (v) => v, read: readMonth },
  text: { mode: 'text', maxLength: 100 },
  name: { mode: 'text', maxLength: 20 },
  pin: { mode: 'numeric', maxLength: 4 },
};
const PERCENT_ERROR = '0%에서 50% 사이로 넣어 주세요.';
const MIN_ERROR = '0 이상으로 넣어 주세요.';
const incomeField = (label, desc) => ({ label, desc, kind: 'man', error: MIN_ERROR, rule: INCOME_RULES.ownIncome, blank: null });
const FIELDS = {
  principal: { label: '빌리는 돈', kind: 'man', error: MIN_ERROR, rule: LOAN_RULES.principal, blank: null },
  rate: { label: '처음 연 금리', kind: 'percent', range: '0%에서 50%', error: PERCENT_ERROR, rule: LOAN_RULES.rate, blank: null },
  months: { label: '만기', kind: 'count', range: '1개월에서 480개월', error: '1개월에서 480개월 사이로 넣어 주세요.', rule: LOAN_RULES.months, blank: null },
  graceMonths: { label: '이자만 내는 기간', kind: 'count', desc: '거치기간이에요', rule: LOAN_RULES.graceMonths },
  startMonth: { label: '첫 납입 달', kind: 'month', desc: '대출 시작월이에요', range: '2000년 1월에서 2100년 12월', error: '2000년 1월에서 2100년 12월 사이로 골라 주세요.', rule: LOAN_RULES.startMonth, min: '2000-01', max: '2100-12' },
  feeRate: { label: '수수료율', kind: 'percent', range: '0%에서 50%', error: PERCENT_ERROR, rule: LOAN_RULES.feeRate },
  feeMonths: { label: '수수료가 붙는 기간', kind: 'count', range: '0에서 480개월', error: '0에서 480개월 사이로 넣어 주세요.', rule: LOAN_RULES.feeMonths },
  ownIncome: incomeField('연소득', '세금 떼기 전 금액이에요'),
  spouseIncome: incomeField('배우자 연소득', '배우자 소득이 없으면 비워 두세요'),
};
const SHEET_FIELDS = {
  date: { label: '', kind: 'month' },
  month: { label: '몇 번째 달', kind: 'count', suffix: '번째' },
  value: { label: '', kind: 'percent' },
  memo: { label: '메모', kind: 'text', optional: true },
  'who-name': { label: '이름', kind: 'name' },
  'who-pin': { label: '숫자 4자리', kind: 'pin' },
};
// 기존 대출 종류. 넣는 값의 이름은 calc.js의 DEBT_RULES와 같아요.
const DEBT_KINDS = {
  creditBullet: { name: '신용대출 · 만기에 한 번에 갚음', desc: '이자만 내다가 만기에 원금을 한 번에 갚는 신용대출이에요.' },
  creditInstallment: { name: '신용대출 · 매달 나눠 갚음', desc: '매달 원금과 이자를 함께 갚는 신용대출이에요.' },
  overdraft: { name: '마이너스통장', desc: '한도 안에서 필요할 때 꺼내 쓰는 대출이에요.', note: '쓴 돈이 아니라 한도 전체가 잡혀요. 쓰지 않아도 한도만큼 빌릴 수 있는 돈이 줄어요.' },
  interestOnly: { name: '이자만 잡히는 대출', desc: '전세자금대출, 예적금담보대출, 보험약관대출이에요.', note: '지금 사는 집의 전세자금대출은 입주하면서 갚을 예정이어도, 대출 심사 때 남아 있으면 이자가 잡힐 수 있어요.' },
  monthly: { name: '매달 갚는 대출', desc: '자동차 할부·리스, 학자금대출, 나눠 갚는 다른 주택담보대출이에요.' },
  other: { name: '그 밖의 대출', desc: '카드론처럼 위에 없는 대출이에요. 1년에 갚는 원금과 이자를 직접 넣어요.', note: '만기에 한 번에 갚는 담보대출처럼 은행이 원금을 여러 해로 나눠 잡는 대출은, 실제로 낸 돈 말고 은행에 물어본 1년 금액을 넣어 주세요.' },
};
const DEBT_FIELDS = {
  balance: { label: '남은 금액', kind: 'man', error: MIN_ERROR },
  limit: { label: '한도', kind: 'man', error: MIN_ERROR },
  rate: { label: '연 금리', kind: 'percent', error: PERCENT_ERROR },
  termYears: { label: '약정 만기', kind: 'years', error: '0보다 큰 햇수로 넣어 주세요.' },
  monthlyPayment: { label: '매달 갚는 돈', kind: 'man', error: MIN_ERROR },
  monthsLeft: { label: '남은 개월 수', kind: 'count', error: MIN_ERROR },
  annualPayment: { label: '1년에 갚는 원금과 이자', kind: 'man', error: MIN_ERROR },
};
const formatValue = (field, value) => (value === null ? '' : KINDS[FIELDS[field].kind].format(value));
const initialTexts = () => Object.fromEntries(Object.keys(FIELDS).map((field) => [field, formatValue(field, INITIAL[field])]));

/* ── 상태 ── */
const SAVE_ENABLED = false; // 이름과 숫자 4자리로 저장하는 기능의 스위치예요. false면 화면에 나오지 않고 어디로도 보내지 않아요.
const STORAGE_KEY = 'mortgage-calculator';
let values = { ...INITIAL }; // 계산에 쓰는, 늘 올바른 값
let texts = initialTexts(); // 입력칸에 보이는 글자. 범위 밖일 수 있어요
let changes = [];
let debts = []; // 기존 대출. 넣은 순서대로
let problems = {}; // 범위 밖이라 앞 값을 쓰고 있는 칸
let revealed = new Set(); // 그 가운데 화면에 알린 칸
let fallback = values; // 칸에 들어올 때의 값. 범위 밖이면 이 값으로 계산해요
let result; // calculate()의 결과. 빌리는 돈·금리·만기 중 하나라도 비어 있으면 null
let method = 'equalPrincipal';

const lastMonth = () => values.months ?? 480; // 만기가 비어 있으면 받을 수 있는 가장 긴 만기

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, pack({ values, texts, changes, debts }));
  } catch { /* 저장을 막은 브라우저에서도 계산은 돼요 */ }
}
function load() {
  try {
    const saved = unpack(localStorage.getItem(STORAGE_KEY));
    if (saved) ({ values, texts, changes, debts } = saved); // 없거나 이상하면 처음 값
  } catch { /* 저장을 막은 브라우저 */ }
}

function readInputs() {
  const next = { ...values };
  problems = {};
  for (const [field, { kind, rule, blank }] of Object.entries(FIELDS)) {
    const empty = texts[field].trim() === '';
    const value = empty && blank !== undefined ? blank : KINDS[kind].parse(texts[field]);
    if (value === null || rule.ok(value)) next[field] = value; // null은 비워 둬도 되는 칸이 빈 것
    else {
      next[field] = fallback[field];
      problems[field] = { empty, kept: fallback[field] === null ? '' : KINDS[kind].read(fallback[field]) };
    }
  }
  const longest = (next.months ?? 480) - 1;
  FIELDS.graceMonths.error = `만기보다 짧게, 0에서 ${longest}개월 사이로 넣어 주세요.`;
  FIELDS.graceMonths.range = `0에서 ${longest}개월`;
  if (next.months !== null && next.graceMonths >= next.months) {
    // 거치기간을 앞 값으로 돌려서 풀리면 그 값으로, 만기를 줄여서 생긴 것이면 만기를 앞 값으로 둬요.
    next.graceMonths = fallback.graceMonths;
    problems.graceMonths = { empty: false, kept: `${fallback.graceMonths}개월` };
    if (next.graceMonths >= next.months) {
      next.months = fallback.months;
      problems.graceMonths.kept = fallback.months === null ? '' : `만기 ${fallback.months}개월`;
    }
  }
  values = next;
}

/* ── 그리기 ── */
const callout = (tone, text, title = '') =>
  `<div class="seed-callout__root seed-callout__root--tone_${tone}"><div class="seed-callout__content">${title && `<span class="seed-callout__title seed-callout__title--tone_${tone}">${title}</span> `}<span class="seed-callout__description seed-callout__description--tone_${tone}">${text}</span></div></div>`;
const button = (id, text, size, name = '') =>
  `<button type="button" id="${id}"${name && ` aria-label="${name}"`} class="seed-action-button seed-action-button--variant_neutralWeak seed-action-button--size_${size} seed-action-button--layout_withText seed-action-button--size_${size}-layout_withText">${icon(ICON.plus)}${text}</button>`;
const action = (id, text, variant = 'neutralWeak', size = 'medium', cls = '') =>
  `<button type="button" id="${id}" class="${cls && `${cls} `}seed-action-button seed-action-button--variant_${variant} seed-action-button--size_${size} seed-action-button--layout_withText seed-action-button--size_${size}-layout_withText">${text}</button>`;
const methodName = (key, tag = 'h3') => `<${tag} class="name"><span class="swatch sw-${key}"></span>${METHODS[key]}</${tag}>`;

function mountField(name, { label, kind, suffix, optional, min, max }) {
  const spec = KINDS[kind];
  const tail = suffix ?? spec.suffix;
  $(`[data-field="${name}"]`).innerHTML = `<div class="seed-field__root">
    <div class="seed-field__header"><label class="seed-field-label__root seed-field-label__root--weight_medium" for="${name}"><span>${label}</span>${optional ? '<span class="seed-field-label__indicatorText">안 써도 돼요</span>' : ''}</label></div>
    <div class="seed-text-input__root seed-text-input__root--variant_outline seed-text-input__root--variant_outline-size_large">
      <input id="${name}" class="seed-text-input__value seed-text-input__value--variant_outline seed-text-input__value--variant_outline-size_large" type="${spec.type ?? 'text'}" autocomplete="off" aria-describedby="${name}-desc"${spec.mode ? ` inputmode="${spec.mode}"` : ''}${spec.maxLength ? ` maxlength="${spec.maxLength}"` : ''}${min ? ` min="${min}" max="${max}"` : ''}>
      ${tail ? `<span class="seed-text-input__suffixText seed-text-input__suffixText--variant_outline seed-text-input__suffixText--variant_outline-size_large">${tail}</span>` : ''}
    </div>
    <div class="seed-field__footer"><span id="${name}-desc"></span></div>
  </div>`;
}
function showFooter(name, error, desc) {
  const input = $('#' + name);
  const footer = $(`#${name}-desc`);
  input.parentElement.toggleAttribute('data-invalid', Boolean(error));
  input.setAttribute('aria-invalid', Boolean(error));
  footer.className = error ? 'seed-field__errorMessage' : 'seed-field__description';
  footer.textContent = error || desc || '';
  footer.parentElement.hidden = !footer.textContent;
}
function mountSegment(name, label, options, onChange) {
  const root = $(`[data-segment="${name}"]`);
  root.className = 'seed-segmented-control__root';
  root.setAttribute('role', 'radiogroup');
  root.setAttribute('aria-label', label);
  root.style.setProperty('--segment-count', Object.keys(options).length);
  root.innerHTML = '<div class="seed-segmented-control__indicator"></div>' + Object.entries(options)
    .map(([value, text]) => `<label class="seed-segmented-control__item"><input class="sr" type="radio" name="${name}" value="${value}">${text}</label>`).join('');
  root.addEventListener('change', (event) => {
    setSegment(name, event.target.value);
    onChange(event.target.value);
  });
}
function setSegment(name, value) {
  const root = $(`[data-segment="${name}"]`);
  root.querySelectorAll('input').forEach((input, index) => {
    input.checked = input.value === value;
    input.parentElement.toggleAttribute('data-checked', input.checked);
    if (input.checked) root.style.setProperty('--segment-index', index);
  });
}

function renderFields() {
  const { months, startMonth } = values;
  // 만기 설명은 넣은 만기로 보여 줘요(거치기간 때문에 앞 만기로 계산 중일 때도).
  const typed = problems.months ? months : KINDS.count.parse(texts.months);
  const length = [Math.floor(typed / 12) && `${Math.floor(typed / 12)}년`, typed % 12 && `${typed % 12}개월`].filter(Boolean).join(' ');
  const descs = {
    principal: values.principal === null ? '' : money(values.principal),
    months: typed ? `${length}, ${readMonth(monthValue(monthNumber(startMonth) + typed - 1))}까지` : '30년은 360개월, 40년은 480개월이에요',
  };
  for (const [field, { kind, error, desc, blank }] of Object.entries(FIELDS)) {
    const amount = blank !== undefined && kind === 'man' && values[field] ? money(values[field]) : '';
    showFooter(field, problems[field] && revealed.has(field) && error, descs[field] ?? (amount && field === 'ownIncome' ? `${amount} · ${desc}` : amount || desc));
  }
  $('label[for="ownIncome"] span').textContent = values.basis === 'couple' ? '본인 연소득' : '연소득';
  $('[data-field="spouseIncome"]').hidden = values.basis !== 'couple';
}
function warnings(fields) {
  return fields.filter((field) => problems[field]?.kept && revealed.has(field)).map((field) => {
    const { label, range } = FIELDS[field];
    const { empty, kept } = problems[field];
    const reason = empty ? '비어 있어서' : range ? `${range} 밖이라` : '0 이상이 아니라서';
    return `${josa(label, '이', '가')} ${reason}, 바로 앞에 넣은 ${josa(kept, '으로', '로')} 계산한 결과예요.`;
  });
}

// 비어 있는 값만 말해요: '처음 연 금리, 만기를 넣으면'
const NEEDED = ['principal', 'rate', 'months'];
const emptyFields = () => NEEDED.filter((field) => values[field] === null);
const whenFilled = (fields) => `${josa(fields.map((field) => FIELDS[field].label).join(', '), '을', '를')} 넣으면`;
const emptyHeadline = () => `${whenFilled(emptyFields())} 두 방식의 총 이자를 비교해 드려요`;
const METHOD_NOTES = { equalPrincipal: '매달 같은 원금을 갚아 내는 돈이 점점 줄어요', equalPayment: '매달 같은 돈을 내요' };
const headline = (tag) => {
  const diff = manGap(result.equalPrincipal.summary.interest, result.equalPayment.summary.interest);
  if (diff === 0) return '두 방식의 총 이자가 같아요';
  return tag(josa(diff > 0 ? METHODS.equalPayment : METHODS.equalPrincipal, '이', '가'), readMan(Math.abs(diff)));
};
const earlyMessage = () => {
  const [a, b] = Object.keys(METHODS).map((key) => values.months - result[key].summary.payoffMonth);
  if (values.principal === 0 || (a === 0 && b === 0)) return '';
  const cause = result.equalPrincipal.summary.extra > 0 ? '중도상환으로 ' : '';
  if (a === b) return `${cause}두 방식 모두 만기보다 ${a}달 일찍 다 갚아요. 그 뒤로는 내는 돈이 없어요.`;
  if (a && b) return `${cause}원금균등은 만기보다 ${a}달, 원리금균등은 ${b}달 일찍 다 갚아요. 그 뒤로는 내는 돈이 없어요.`;
  return `${cause}${a ? METHODS.equalPrincipal : METHODS.equalPayment}은 만기보다 ${a || b}달 일찍 다 갚아요.`;
};

function renderSummary() {
  if (!result) {
    $('#summary').innerHTML = `<h2 class="block-title" id="summary-title" tabindex="-1">${emptyHeadline()}</h2>
      <p class="desc">같은 조건에서 갚는 방식만 다를 때 총 이자, 매달 내는 돈, 다 갚는 달이 얼마나 다른지 보여요.</p>
      <div class="cards">${Object.keys(METHODS).map((key) => `<div class="card">${methodName(key)}<span class="sub">${METHOD_NOTES[key]}</span></div>`).join('')}</div>
      <div class="btns">${action('to-cond', '대출 조건 넣기', 'neutralSolid', 'medium', 'phone-only')}${SAVE_ENABLED ? action('load-open2', '저장해 둔 값 불러오기') : ''}</div>`;
    $('#mini').innerHTML = '';
    return;
  }
  const { equalPrincipal: { summary: a }, equalPayment: { summary: b }, difference } = result;
  const { months } = values;
  const rows = [
    ['첫 달 내는 돈', 'firstPayment'], [`${Math.ceil(months / 2)}번째 달 내는 돈`, 'middlePayment'], ['마지막으로 내는 달의 돈', 'lastPayment'],
    ['총 낸 돈', 'total'], ['정기 원금 합계', 'principal'], ['중도상환 합계', 'extra'], ['중도상환수수료 합계', 'fee'],
  ];
  const early = earlyMessage();
  $('#summary').innerHTML = `
    <div class="notices">${warnings(Object.keys(LOAN_RULES)).map((text) => callout('warning', text)).join('')}</div>
    <h2 class="headline" id="summary-title" tabindex="-1">${headline((name, amount) => `총 이자는 ${name}<br><em>${amount}</em> 더 많아요`)}</h2>
    <p class="desc">같은 조건에서 갚는 방식만 다를 때의 차이예요.</p>
    <div class="cards">${Object.keys(METHODS).map((key) => {
      const { interest, payoffMonth } = result[key].summary;
      return `<div class="card">${methodName(key)}
        <span class="sub">${METHOD_NOTES[key]}</span>
        <span class="sub">총 이자</span>
        <span class="big">${money(interest)}</span>
        <span class="sub">${payoffMonth < months ? `${payoffMonth}번째 달(${nthMonth(payoffMonth)})에 다 갚아요` : `${nthMonth(payoffMonth)}에 다 갚아요`}</span>
      </div>`;
    }).join('')}</div>
    ${early && `<div class="after-cards">${callout('positive', early)}</div>`}
    <table class="cmp">
      <caption class="sr">두 방식 자세히 비교</caption>
      <thead><tr><th scope="col"><span class="sr">항목</span></th><th scope="col">원금균등</th><th scope="col">원리금균등</th><th scope="col" class="diff">차이</th></tr></thead>
      <tbody>${rows.map(([label, key]) => `<tr><th scope="row">${label}</th><td>${money(a[key])}</td><td>${money(b[key])}</td><td class="diff">${readMan(manGap(a[key], b[key]))}</td></tr>`).join('')}
        <tr><th scope="row">다 갚는 달</th><td>${a.payoffMonth}번째 달</td><td>${b.payoffMonth}번째 달</td><td class="diff">${difference.payoffMonth === 0 ? '같아요' : `${difference.payoffMonth}달`.replace('-', '−')}</td></tr>
      </tbody>
    </table>
    <p class="fineprint">차이는 원리금균등에서 원금균등을 뺀 값이에요.</p>`;
  $('#mini').innerHTML = headline((name, amount) => `총 이자는 <b>${name} ${amount}</b> 더 많아요`);
}

const changeTitle = ({ type, month, value }) =>
  type === 'rate' ? `${nthMonth(month)}부터 연 ${percentText(value)}%` : `${nthMonth(month)}에 ${money(value)} 더 갚기`;
function changeNote({ type, month, value }) {
  if (month > lastMonth()) return '만기 뒤라 계산에서 빠졌어요';
  if (type !== 'extra' || !result) return '';
  const capped = Object.keys(METHODS).filter((key) => result[key].rows[month - 1].extra < value);
  if (capped.length === 0) return '';
  return `${capped.length === 1 ? `${METHODS[capped[0]]}은 ` : ''}남은 빚이 더 적어서 남은 빚만큼만 갚아요`;
}
const listItem = (attribute, title, detail, out) => `<li${out ? ' class="out"' : ''}><button type="button" class="seed-list-item__root" ${attribute}>
  <span class="seed-list-item__content"><span class="seed-list-item__title">${title}</span><span class="seed-list-item__detail">${detail}</span></span>
  <span class="seed-list-item__suffix">${icon(ICON.next)}<span class="sr">고치기</span></span></button></li>`;
const emptyList = (text, action) => `<div class="empty">${callout('neutral', text)}${action}</div>`;
function renderChanges() {
  changes.sort((a, b) => a.month - b.month || (a.type === 'rate' ? -1 : 1));
  const out = changes.filter(({ month }) => month > lastMonth()).length;
  $('#changes').innerHTML = `
    <div class="sec-head"><div><h2 class="block-title" id="changes-title">금리 변경·중도상환을 넣으면 그 달부터 다시 계산돼요</h2><p class="desc">넣은 변경은 두 방식에 똑같이 적용돼요.</p></div>
      ${changes.length && result ? button('add', '넣기', 'small', '금리 변경·중도상환 넣기') : ''}</div>
    <div class="notices">${out ? callout('warning', `만기를 줄여서 ${out}건이 계산에서 빠졌어요. 만기를 늘리면 다시 계산에 들어가요.`) : ''}</div>
    ${changes.length
      ? `<ul class="list">${changes.map((change, index) => listItem(`data-edit="${index}"`, changeTitle(change),
        [`${change.month}번째 달`, escape(change.memo), changeNote(change)].filter(Boolean).join(' · '), change.month > lastMonth())).join('')}</ul>`
      : !result ? callout('neutral', `${whenFilled(emptyFields())} 금리가 바뀌거나 돈을 미리 갚는 달을 넣어 볼 수 있어요.`) : emptyList('금리가 바뀌거나 돈을 미리 갚을 계획이 있으면 달을 골라 넣어 보세요. 넣지 않으면 처음 연 금리로 만기까지 갚는다고 보고 계산해요.', button('add', '금리 변경·중도상환 넣기', 'medium'))}`;
}

function renderLimit() {
  // 가장 크게 빌릴 수 있는 돈에는 빌리는 돈이 쓰이지 않아서, 비어 있으면 0으로 두고 계산해요.
  const { result: limit } = calculateLimit({ ...values, principal: values.principal ?? 0 }, values, debts);
  const notices = warnings(['ownIncome', ...(values.basis === 'couple' ? ['spouseIncome'] : [])]);
  const percent = limit?.limitPercent;
  const annualIncome = values.ownIncome || (values.basis === 'couple' && values.spouseIncome);
  $('#dsr').innerHTML = `<div class="notices">${notices.map((text) => callout('warning', text)).join('')}</div>` + (limit === null
    ? callout('neutral', '기준 안에서 가장 크게 빌릴 수 있는 돈과, 빌리려는 돈의 DSR이 은행 기준 안인지 보여 드려요.', whenFilled([...emptyFields(), ...(annualIncome ? [] : ['ownIncome'])]))
    : values.principal === null
    ? callout('neutral', '그 돈의 DSR이 몇 %이고 은행 기준 안인지 보여 드려요. 아래 가장 크게 빌릴 수 있는 돈을 보고 정해도 돼요.', '빌리는 돈을 넣으면')
    : `<p class="desc dsr-lead">지금 ${money(values.principal)}을 빌리면 DSR은 이만큼이에요. 기준은 ${percent}%예요.</p>
      <div class="dsr-tiles">${Object.keys(METHODS).map((key) => {
        const { withinLimit, withoutDebts } = limit[key];
        return `<div class="dsr-tile">${methodName(key)}
          <span class="dsr-num">${dsrText(limit[key], percent)}</span>
          <span class="seed-badge__root seed-badge__root--size_medium seed-badge__root--tone_${withinLimit ? 'positive' : 'critical'}-variant_weak">${icon(withinLimit ? ICON.ok : ICON.warn, 'ico seed-badge__prefix seed-badge__prefix--size_medium')}<span class="seed-badge__label">기준 ${percent}%${withinLimit ? ' 안이에요' : '를 넘어요'}</span></span>
          ${debts.length ? `<span class="was">기존 대출이 없으면 ${dsrText(withoutDebts, percent)}</span>` : ''}</div>`;
      }).join('')}</div>`);
  $('#max').hidden = limit === null;
  $('#max').innerHTML = limit === null ? '' : `<h3 class="sub-title">기준 ${percent}% 안에서 가장 크게 빌릴 수 있는 돈</h3>
    <div class="max-rows">${Object.keys(METHODS).map((key) => {
      const { maxPrincipal, incomeMultiple, withoutDebts, maxPrincipalDecrease } = limit[key];
      const max = readMan(floorMan(maxPrincipal));
      const multiple = `<span class="m">연소득의 ${incomeMultiple.toFixed(1)}배</span>`;
      return `<div class="max-row">${methodName(key, 'h4')}${debts.length
        ? `${multiple}<div class="flow"><span class="before">기존 대출이 없을 때 ${readMan(floorMan(withoutDebts.maxPrincipal))}</span>${icon(ICON.arrow)}<span class="after">있을 때 ${max}</span><span class="less">${readMan(floorMan(maxPrincipalDecrease))} 줄어요</span></div>`
        : `<span class="v">${max}</span>${multiple}`}</div>`;
    }).join('')}</div>
    <p class="fineprint">어림값이에요. 실제 한도는 집값 기준 한도와 은행 내부 기준도 함께 봐서 더 적게 나올 수 있어요. 원금균등의 DSR은 갚는 기간 전체의 1년 평균으로 계산했는데, 은행마다 첫해 기준 등으로 다르게 볼 수 있어요.</p>`;
}

// 목록과 뺀 뒤 안내에서 그 대출을 알아보게 하는 금액
function debtAmount(debt) {
  if (debt.type === 'monthly') return `매달 ${money(debt.monthlyPayment)}`;
  if (debt.type === 'overdraft') return `한도 ${money(debt.limit)}`;
  return debt.type === 'other' ? `1년에 ${money(debt.annualPayment)}` : `남은 ${money(debt.balance)}`;
}
function debtDetail(debt) {
  const annual = `1년에 ${money(annualDebt(debt))}으로 잡혀요`;
  if (debt.type === 'other') return annual;
  return `${debtAmount(debt)} · ${debt.type === 'monthly' ? `남은 ${debt.monthsLeft}개월` : `연 ${percentText(debt.rate)}%`} · ${annual}`;
}
function renderDebts() {
  $('#debts').innerHTML = `
    <div class="sec-head"><div><h3 class="sub-title">기존 대출을 넣으면 빌릴 수 있는 돈이 얼마나 줄어드는지 보여요</h3>
      <p class="desc">종류와 아는 값만 넣으면 1년에 갚는 돈을 대신 계산해 DSR에 더해요. 규정을 바탕으로 한 어림값이고, 은행은 신용정보 자료로 직접 계산해서 결과가 다를 수 있어요.</p>
      <p class="desc">입주하면서 잔금대출로 갚아 없어지는 중도금대출은 넣지 않아요.</p></div>
      ${debts.length ? button('add-debt', '넣기', 'small', '기존 대출 넣기') : ''}</div>
    <div class="notices">${values.basis === 'couple' ? callout('warning', '부부합산은 배우자 소득을 합치는 대신 배우자 빚도 함께 계산하는 규정이라, 배우자 명의 대출도 모두 넣어 주세요.', '배우자 명의 대출도 넣어요') : ''}</div>
    ${debts.length
      ? `<ul class="list">${debts.map((debt, index) => listItem(`data-edit-debt="${index}"`, DEBT_KINDS[debt.type].name, debtDetail(debt))).join('')}</ul>
        <div class="debt-sum"><span>기존 대출로 1년에 갚는 돈</span><b>${money(debts.reduce((total, debt) => total + annualDebt(debt), 0))}</b></div>`
      : emptyList('신용대출·마이너스통장·자동차 할부·전세자금대출처럼 지금 가진 대출이 있으면 넣어 주세요. 없으면 그대로 두면 돼요.', button('add-debt', '기존 대출 넣기', 'medium'))}`;
}

const tableOpen = () => !$('#table-panel').hidden;
function renderTable() {
  $('#table .seed-accordion__root').hidden = !result;
  $('#table-empty').hidden = Boolean(result);
  $('#table').setAttribute('aria-labelledby', result ? 'table-title' : 'table-empty-title');
  if (!result) {
    $('#table-empty .desc').textContent = `${whenFilled(emptyFields())} 달마다 갚는 돈과 남은 빚을 표로 볼 수 있어요.`;
    return;
  }
  $('#table-title').textContent = `달별 내역을 펼치면 ${values.months}달의 숫자를 모두 볼 수 있어요`;
  if (!tableOpen()) return;
  const cellMoney = (amount) => money(amount).replace(' 원', ''); // 단위는 표 이름과 표 아래 글로 알려요
  const columns = [
    ['달', (r) => r.month], ['납입 달', (r) => readMonth(r.date), 'l'], ['달 초 남은 빚', (r) => cellMoney(r.opening)], ['금리', (r) => percentText(r.rate) + '%'],
    ...(method === 'equalPayment' ? [['정기 납입액', (r) => cellMoney(r.payment)]] : []),
    ['정기 원금', (r) => cellMoney(r.principal)], ['이자', (r) => cellMoney(r.interest)], ['중도상환액', (r) => cellMoney(r.extra)], ['수수료', (r) => cellMoney(r.fee)],
    ['그 달 내는 돈', (r) => cellMoney(r.total)], ['달 말 남은 빚', (r) => cellMoney(r.closing)], ['상태', (r) => r.status.join('·'), 'l'], ['메모', (r) => escape(r.memos.join(' · ')), 'l'],
  ];
  const cls = (c) => (c ? ` class="${c}"` : '');
  const scroller = $('#table-scroll');
  scroller.setAttribute('aria-label', `${METHODS[method]} 달별 내역, 금액 단위 만 원`);
  scroller.innerHTML = `<table class="tbl"><thead><tr>${columns.map(([name, , c]) => `<th scope="col"${cls(c)}>${name}</th>`).join('')}</tr></thead><tbody>${
    result[method].rows.map((row) => `<tr${cls(row.status.length && 'mark')}>${columns.map(([, cell, c], i) => (i ? `<td${cls(c)}>${cell(row)}</td>` : `<th scope="row">${cell(row)}</th>`)).join('')}</tr>`).join('')
  }</tbody></table>`;
}
function openTable(open) {
  const panel = $('#table-panel');
  panel.hidden = !open;
  panel.toggleAttribute('data-open', open);
  $('#table-toggle').setAttribute('aria-expanded', open);
  $('#table .seed-accordion__suffixIcon').toggleAttribute('data-open', open);
  if (open) renderTable();
  else $('#table-scroll').innerHTML = '';
}

/* ── 그래프 ── */
const niceStep = (v) => {
  const power = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 5].find((n) => v / power <= n) ?? 10) * power;
};
const axisMoney = (n) => (n >= 1e8 ? comma(Math.round(n / 1e7) / 10) + '억' : n > 0 ? comma(roundMan(n)) + '만' : '0');

function drawChart(id, series, cap) {
  const box = $(id);
  const svg = box.querySelector('svg');
  const tip = box.querySelector('.tip');
  const keys = Object.keys(METHODS);
  const [W, H, L, R, T, B] = [svg.clientWidth || 600, 220, 44, 78, 12, 24];
  const n = values.months;
  const max = cap || Math.max(...series.flat()) || 1e4;
  const step = Math.max(1e4, niceStep(max / 4));
  const top = Math.ceil(max / step) * step;
  const x = (i) => L + ((W - L - R) * i) / Math.max(1, n - 1);
  const y = (v) => T + (H - T - B) * (1 - Math.min(v, top) / top);
  let html = '';
  for (let v = 0; v <= top; v += step) html += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${axisMoney(v)}</text>`;
  const years = [1, 2, 5].find((s) => n / 12 <= s * 5) ?? 10;
  for (let year = 0; year * 12 <= n; year += years) html += `<text x="${x(Math.min(year * 12, n - 1))}" y="${H - 6}" text-anchor="middle">${Number(values.startMonth.slice(0, 4)) + year}년</text>`;
  series.forEach((line, k) => {
    html += `<path class="${keys[k]}" d="${line.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')}"/>`;
    line.forEach((v, i) => { if (v > top || n === 1) html += `<circle class="${keys[k]}" cx="${x(i)}" cy="${y(v)}" r="4"/>`; });
  });
  // 이름표: 끝점이 떨어져 있으면 끝에, 겹치면 두 선이 가장 벌어진 곳에 위아래로
  const ends = series.map((line) => y(line[line.findLastIndex((v) => v > 0)] ?? 0));
  if (Math.abs(ends[0] - ends[1]) >= 14) keys.forEach((key, k) => { html += `<text class="lbl" x="${W - R + 6}" y="${ends[k] + 4}">${METHODS[key]}</text>`; });
  else {
    const gap = (i) => (Math.max(series[0][i], series[1][i]) > top ? -1 : Math.abs(series[0][i] - series[1][i]));
    let widest = 0;
    for (let i = 1; i < n; i++) if (gap(i) > gap(widest)) widest = i;
    const upper = series[0][widest] >= series[1][widest] ? 0 : 1;
    const anchor = widest < n * 0.15 ? 'start' : widest > n * 0.85 ? 'end' : 'middle';
    keys.forEach((key, k) => { html += `<text class="lbl" x="${x(widest)}" y="${y(series[k][widest]) + (k === upper ? -8 : 18)}" text-anchor="${anchor}">${METHODS[key]}</text>`; });
  }
  svg.innerHTML = html + `<line class="cursor" y1="${T}" y2="${H - B}"/><rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/>`;

  const cursor = svg.querySelector('.cursor');
  const hide = () => { cursor.style.visibility = 'hidden'; tip.style.display = 'none'; };
  hide();
  svg.onpointerdown = svg.onpointermove = (event) => {
    const i = Math.max(0, Math.min(n - 1, Math.round(((event.clientX - svg.getBoundingClientRect().left - L) / (W - L - R)) * (n - 1))));
    cursor.setAttribute('x1', x(i));
    cursor.setAttribute('x2', x(i));
    cursor.style.visibility = 'visible';
    tip.style.display = 'block';
    tip.textContent = [`${i + 1}번째 달 · ${nthMonth(i + 1)}`, ...keys.map((key, k) => `${METHODS[key]} ${money(series[k][i])}`)].join('\n');
    tip.style.left = Math.max(0, Math.min(x(i) + 12, W - tip.offsetWidth)) + 'px';
  };
  svg.onpointerleave = hide;
  return series.flat().some((v) => v > top);
}
function renderCharts() {
  for (const part of document.querySelectorAll('.a-charts [data-filled]')) part.hidden = !result;
  $('#charts-empty').innerHTML = result ? '' : callout('neutral', `${whenFilled(emptyFields())} 그래프가 그려져요.`);
  if (!result) return;
  const rows = Object.keys(METHODS).map((key) => result[key].rows);
  const middle = Math.ceil(values.months / 2);
  const [a, b] = Object.keys(METHODS).map((key) => result[key].summary);
  // 달별 변경이나 거치기간이 없을 때만 선의 모양을 말로 풀고, 있으면 숫자로 알려요.
  const plain = values.graceMonths === 0 && values.rate > 0 && !changes.some(({ month }) => month <= values.months);
  drawChart('#chart-balance', rows.map((list) => list.map((row) => row.closing)));
  $('#chart-balance svg').setAttribute('aria-label', `남은 빚 그래프. ${plain
    ? `원금균등은 ${money(values.principal)}에서 일정하게 줄고, 원리금균등은 처음에 천천히 줄다가 나중에 빨리 줄어요.`
    : `${money(values.principal)}에서 시작해 ${middle}번째 달에는 원금균등 ${money(rows[0][middle - 1].closing)}, 원리금균등 ${money(rows[1][middle - 1].closing)}이 남아요.`} 원금균등은 ${nthMonth(a.payoffMonth)}, 원리금균등은 ${nthMonth(b.payoffMonth)}에 0원이 돼요.`);
  // 중도상환한 달이 나머지 선을 바닥에 깔지 않게, 축은 정기 납입 최대값의 1.25배까지만 그려요.
  const regular = Math.max(...rows.flat().map((row) => row.payment)) * 1.25;
  $('#cap-note').hidden = !drawChart('#chart-payment', rows.map((list) => list.map((row) => row.total)), regular);
  const story = ({ firstPayment, middlePayment, lastPayment }) => `첫 달 ${money(firstPayment)}, ${middle}번째 달 ${money(middlePayment)}, 마지막으로 내는 달 ${money(lastPayment)}이에요.`;
  $('#chart-payment svg').setAttribute('aria-label', `매달 내는 돈 그래프. ${plain
    ? `원금균등은 첫 달 ${money(a.firstPayment)}에서 점점 줄고, 원리금균등은 ${money(b.firstPayment)} 안팎으로 거의 같아요.`
    : `원금균등은 ${story(a)} 원리금균등은 ${story(b)}`}`);
}

let speakTimer;
function speak() {
  clearTimeout(speakTimer);
  speakTimer = setTimeout(() => {
    $('#live').textContent = [...warnings(Object.keys(FIELDS)), result ? headline((name, amount) => `총 이자는 ${name} ${amount} 더 많아요`) : emptyHeadline()].join(' ');
  }, 1000);
}
function update() {
  readInputs();
  ({ result } = calculate(values, changes));
  renderFields();
  renderSummary();
  renderChanges();
  renderCharts();
  renderLimit();
  renderDebts();
  renderTable();
  renderSave();
}
function commit() {
  update();
  save();
  speak();
}

/* ── 입력칸 ── */
// 금액에 쉼표를 넣고, 커서는 같은 숫자 뒤에 그대로 둬요.
function groupDigits(input) {
  const digits = input.value.replace(/[,\s]/g, '');
  if (!/^\d+$/.test(digits)) return;
  const before = input.value.slice(0, input.selectionStart).replace(/\D/g, '').length;
  input.value = comma(Number(digits));
  let caret = 0;
  for (let seen = 0; seen < before && caret < input.value.length; caret++) if (/\d/.test(input.value[caret])) seen++;
  input.setSelectionRange(caret, caret);
}
function bindField(field) {
  const input = $('#' + field);
  const { kind } = FIELDS[field];
  input.addEventListener('focus', () => { fallback = values; });
  input.addEventListener('input', () => {
    if (kind === 'man') groupDigits(input);
    texts[field] = input.value;
    // 지우고 다시 쓰는 중이거나 년·월을 넣는 중이면, 칸을 떠날 때 알려요.
    if (input.value.trim() === '' || kind === 'month') revealed.delete(field);
    else revealed.add(field);
    if (field === 'months') revealed.add('graceMonths'); // 만기를 줄여서 거치기간이 만기를 넘을 때
    commit();
  });
  input.addEventListener('blur', () => {
    if (!problems[field] || revealed.has(field)) return;
    revealed.add(field);
    commit();
  });
}

/* ── 넣기·고치기 시트 ── */
let editing = null; // 고치는 변경. 새로 넣을 때는 null
let type = 'rate';
let opener = null; // 시트를 닫으면 초점을 돌려줄 곳을 찾는 함수
const typeKind = () => (type === 'rate' ? 'percent' : 'man');
const sheetMonth = () => KINDS.count.parse($('#month').value);

function renderSheetType() {
  setSegment('type', type);
  $('label[for="date"] span').textContent = type === 'rate' ? '바뀌는 달' : '갚는 달';
  $('[data-field="value"]').innerHTML = '';
  mountField('value', { label: type === 'rate' ? '이 달부터 쓸 연 금리' : '더 갚을 돈', kind: typeKind() });
  $('#value').addEventListener('input', () => {
    if (type === 'extra') groupDigits($('#value'));
    showValue(false);
  });
  showValue(false);
}
function valueError() {
  const text = $('#value').value;
  if (text.trim() === '') return type === 'rate' ? '새 연 금리를 넣어 주세요.' : '더 갚을 돈을 넣어 주세요.';
  if (CHANGE_RULES[type].ok(KINDS[typeKind()].parse(text))) return '';
  return type === 'rate' ? PERCENT_ERROR : MIN_ERROR;
}
function showValue(submitted) {
  const error = valueError();
  const amount = error ? '' : `${money(KINDS[typeKind()].parse($('#value').value))} · `;
  const desc = type === 'rate' ? '다음 금리 변경 전까지 이 금리가 이어져요' : `${amount}남은 빚보다 많으면 남은 빚만큼만 갚은 것으로 계산해요.`;
  showFooter('value', (submitted || $('#value').value.trim() !== '') && error, desc);
  return error;
}
function whenError() {
  const month = sheetMonth();
  if ($('#month').value.trim() === '' && $('#date').value.trim() === '') return `${type === 'rate' ? '바뀌는' : '갚는'} 달을 넣어 주세요.`;
  if (!(month >= 1 && month <= lastMonth())) return `1번째 달(${nthMonth(1)})에서 ${lastMonth()}번째 달(${nthMonth(lastMonth())}) 사이로 넣어 주세요.`;
  const taken = changes.some((change) => change !== editing && change.type === type && change.month === month);
  return taken ? `${nthMonth(month)}에는 이미 ${josa(TYPES[type], '이', '가')} 있어요. 목록에서 그 변경을 눌러 고쳐 주세요.` : '';
}
// 넣는 중에는 같은 달 중복만 바로 알리고, 나머지는 칸을 떠나거나 넣기를 누를 때 알려요.
function showWhen(all) {
  const error = whenError();
  const duplicate = error.includes('이미');
  const shown = all || duplicate ? error : '';
  $('#when-error').textContent = shown;
  for (const name of ['date', 'month']) {
    $('#' + name).parentElement.toggleAttribute('data-invalid', Boolean(shown));
    $('#' + name).setAttribute('aria-invalid', Boolean(shown));
  }
  $('#submit').disabled = duplicate;
  return error;
}
function openSheet(change, returnTo) {
  editing = change;
  opener = returnTo;
  type = change?.type ?? 'rate';
  $('#sheet-title').textContent = change ? '변경 고치기' : '금리 변경·중도상환 넣기';
  $('#submit').textContent = change ? '고치기' : '넣기';
  $('#remove').hidden = !change;
  $('#date').min = values.startMonth;
  $('#date').max = monthValue(monthNumber(values.startMonth) + lastMonth() - 1);
  $('#date').value = change ? monthValue(monthNumber(values.startMonth) + change.month - 1) : '';
  $('#month').value = change?.month ?? '';
  $('#memo').value = change?.memo ?? '';
  $('#when-desc').textContent = `둘 중 하나만 넣으면 다른 쪽은 저절로 채워져요. 1번째 달(${nthMonth(1)})에서 ${lastMonth()}번째 달(${nthMonth(lastMonth())}) 사이로 넣어요.`;
  renderSheetType();
  if (change) $('#value').value = KINDS[typeKind()].format(change.value);
  showValue(false);
  showWhen(Boolean(change));
  $('#sheet').showModal();
  $('#date').focus();
}
function submitSheet(event) {
  event.preventDefault();
  const when = showWhen(true);
  const value = showValue(true);
  if (when || value) return $(when ? '#month' : '#value').focus();
  const change = { month: sheetMonth(), type, value: KINDS[typeKind()].parse($('#value').value), memo: $('#memo').value.trim() };
  changes = [...changes.filter((item) => item !== editing), change];
  opener = () => $(`[data-edit="${changes.indexOf(change)}"]`);
  hideSnackbar();
  commit();
  $('#sheet').close();
}
function removeChange(event) {
  const removed = editing;
  changes = changes.filter((item) => item !== removed);
  commit();
  // 키보드로 뺐으면 바로 되돌릴 수 있게 '되돌리기'로 초점을 옮겨요.
  const byKeyboard = event.detail === 0;
  showSnackbar('#add', `${nthMonth(removed.month)} ${josa(TYPES[removed.type], '을', '를')} 뺐어요`, () => {
    changes = [...changes, removed];
    commit();
    $(`[data-edit="${changes.indexOf(removed)}"]`).focus();
  });
  opener = () => (byKeyboard ? $('#undo') : $('#add') ?? $('#principal'));
  $('#sheet').close();
}

/* ── 기존 대출 시트: 종류를 고르면 그 종류에 필요한 값만 물어요 ── */
let editingDebt = null; // 고치는 대출. 새로 넣을 때는 null
let debtType = null;
let debtTexts = {}; // 종류를 바꿔도 같은 칸의 값은 남아 있어요
const debtFields = () => Object.keys(DEBT_RULES[debtType]);
const debtInput = (field) => $(`#debt-${field}`);
const readDebt = () => ({ type: debtType, ...Object.fromEntries(debtFields().map((field) => [field, KINDS[DEBT_FIELDS[field].kind].parse(debtInput(field).value)])) });

// 값을 살피고, 처음으로 틀린 칸의 이름을 돌려줘요.
function checkDebt(submitted) {
  const debt = readDebt();
  const wrong = debtFields().filter((field) => {
    const { label, kind, error } = DEBT_FIELDS[field];
    const empty = debtInput(field).value.trim() === '';
    const ok = DEBT_RULES[debtType][field].ok(debt[field]);
    const message = empty ? `${josa(label, '을', '를')} 넣어 주세요.` : error;
    showFooter(`debt-${field}`, !ok && (submitted || !empty) && message, ok && kind === 'man' && money(debt[field]));
    return !ok;
  });
  $('#debt-preview').innerHTML = wrong.length ? '' : callout('neutral', `1년에 갚는 돈으로 ${money(annualDebt(debt))}이 잡혀요. 이만큼 DSR에 더해져요.`);
  return wrong[0];
}
function showDebtKinds() {
  $('#debt-kinds').hidden = false;
  $('#debt-values').hidden = $('#debt-footer').hidden = true;
  $('#debt-kinds [role="radiogroup"]').innerHTML = Object.entries(DEBT_KINDS).map(([type, { name, desc }]) => {
    const checked = type === debtType ? ' data-checked' : '';
    return `<label class="seed-select-box__root"${checked}><input class="sr" type="radio" name="debt-type" value="${type}"${checked && ' checked'}>
      <span class="seed-select-box__trigger seed-select-box__trigger--layout_horizontal"><span class="seed-select-box__content seed-select-box__content--layout_horizontal">
        <span class="seed-select-box__body"><span class="seed-select-box__label">${name}</span><span class="seed-select-box__description">${desc}</span></span></span>
        <span class="seed-radiomark__root seed-radiomark__root--size_medium seed-radiomark__root--tone_neutral"${checked}><span class="seed-radiomark__icon seed-radiomark__icon--size_medium seed-radiomark__icon--tone_neutral"${checked}></span></span></span></label>`;
  }).join('');
}
const focusDebtKind = () => ($('[name="debt-type"]:checked') ?? $('[name="debt-type"]')).focus();
function showDebtValues() {
  const { name, desc, note } = DEBT_KINDS[debtType];
  const fields = debtFields();
  $('#debt-kinds').hidden = true;
  $('#debt-values').hidden = $('#debt-footer').hidden = false;
  $('#debt-values').innerHTML = `<div class="kind-row"><div><span class="seed-field-label__root seed-field-label__root--weight_medium">대출 종류</span>
      <p class="kind-name">${name}</p><p class="desc">${desc}</p></div>
      <button type="button" id="debt-change" aria-label="대출 종류 바꾸기" class="seed-action-button seed-action-button--variant_neutralWeak seed-action-button--size_small seed-action-button--layout_withText seed-action-button--size_small-layout_withText">바꾸기</button></div>
    <div class="${debtType === 'monthly' ? 'row2' : 'stack'}">${fields.map((field) => `<div data-field="debt-${field}"></div>`).join('')}</div>
    ${note ? callout('warning', note) : ''}
    <div id="debt-preview"></div>`;
  for (const field of fields) {
    mountField(`debt-${field}`, DEBT_FIELDS[field]);
    const input = debtInput(field);
    input.value = debtTexts[field] ?? '';
    input.addEventListener('input', () => {
      if (DEBT_FIELDS[field].kind === 'man') groupDigits(input);
      debtTexts[field] = input.value;
      checkDebt(false);
    });
  }
  $('#debt-change').addEventListener('click', () => { showDebtKinds(); focusDebtKind(); });
  checkDebt(false);
}
function openDebtSheet(debt, returnTo) {
  editingDebt = debt;
  opener = returnTo;
  debtType = debt?.type ?? null;
  debtTexts = debt ? Object.fromEntries(debtFields().map((field) => [field, KINDS[DEBT_FIELDS[field].kind].format(debt[field])])) : {};
  $('#debt-title').textContent = debt ? '기존 대출 고치기' : '기존 대출 넣기';
  $('#debt-submit').textContent = debt ? '고치기' : '넣기';
  $('#debt-remove').hidden = !debt;
  if (debt) showDebtValues();
  else showDebtKinds();
  $('#debt-sheet').showModal();
  if (debt) debtInput(debtFields()[0]).focus();
  else focusDebtKind();
}
function pickDebtKind(input) {
  debtType = input.value;
  showDebtValues();
  debtInput(debtFields()[0]).focus();
}
function submitDebt(event) {
  event.preventDefault();
  if ($('#debt-values').hidden) return;
  const wrong = checkDebt(true);
  if (wrong) return debtInput(wrong).focus();
  const debt = readDebt();
  debts = editingDebt ? debts.map((item) => (item === editingDebt ? debt : item)) : [...debts, debt];
  opener = () => $(`[data-edit-debt="${debts.indexOf(debt)}"]`);
  hideSnackbar();
  commit();
  $('#debt-sheet').close();
}
function removeDebt(event) {
  const before = debts;
  const removed = editingDebt;
  debts = debts.filter((item) => item !== removed);
  commit();
  const byKeyboard = event.detail === 0;
  showSnackbar('#add-debt', `${DEBT_KINDS[removed.type].name}(${debtAmount(removed)})을 뺐어요`, () => {
    debts = before;
    commit();
    $(`[data-edit-debt="${debts.indexOf(removed)}"]`).focus();
  });
  opener = () => (byKeyboard ? $('#undo') : $('#add-debt'));
  $('#debt-sheet').close();
}

/* ── 한 일을 알리는 안내 ── */
let snackbarHome; // 안내가 사라질 때 초점이 갈 곳
let snackbarTimer;
function hideSnackbar() {
  clearTimeout(snackbarTimer);
  const focused = $('#snackbar').contains(document.activeElement);
  $('#snackbar').innerHTML = '';
  if (focused) ($(snackbarHome) ?? $('#principal')).focus();
}
function showSnackbar(home, message, undo) {
  snackbarHome = home;
  $('#snackbar').innerHTML = `<div class="seed-snackbar__root" data-open><div class="seed-snackbar__content"><span class="seed-snackbar__message">${message}</span>${undo ? '<button type="button" class="seed-snackbar__actionButton" id="undo">되돌리기</button>' : ''}</div></div>`;
  $('#undo')?.addEventListener('click', () => { hideSnackbar(); undo(); });
  waitSnackbar();
}
function waitSnackbar() {
  clearTimeout(snackbarTimer);
  snackbarTimer = setTimeout(() => {
    // 마우스를 올렸거나 초점이 있으면 사라지지 않고 기다려요.
    if ($('#snackbar').matches(':hover, :focus-within')) waitSnackbar();
    else hideSnackbar();
  }, 6000);
}

/* ── 처음 값으로 ── */
function openReset() {
  const filled = ['넣은 대출 조건', changes.length && `금리 변경·중도상환 ${changes.length}건`, (values.ownIncome || values.spouseIncome) && '연소득', debts.length && '기존 대출'].filter(Boolean).join(', ');
  $('#reset-desc').textContent = `${josa(filled, '이', '가')} 모두 지워져요.${link ? ` 이 브라우저가 기억한 이름과 숫자도 지워지지만, ‘${link.name}’ 이름으로 저장해 둔 값은 그대로 있어요.` : ''}`;
  opener = () => $('#reset');
  $('#reset-dialog').showModal();
}
function fillInputs() {
  for (const field of Object.keys(FIELDS)) $('#' + field).value = texts[field];
  setSegment('basis', values.basis);
  setSegment('sector', values.sector);
}
function reset() {
  values = fallback = { ...INITIAL };
  texts = initialTexts();
  changes = [];
  debts = [];
  revealed = new Set();
  method = 'equalPrincipal';
  setSegment('method', method);
  openTable(false);
  hideSnackbar();
  turn++; // 저장하는 중이었으면 끝나도 이름과 숫자를 다시 기억하지 않아요
  pending = null;
  setLink(null);
  fillInputs();
  update();
  speak();
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* 저장을 막은 브라우저 */ }
  $('#reset-dialog').close();
}

/* ── 이름과 숫자 4자리로 저장하기 ── */
const LINK_KEY = 'mortgage-calculator-link';
const storage = connect(send);
let link = null; // 이 브라우저가 기억하는 저장값: { name, pin, data, savedAt }. data는 저장한 때의 값 묶음
let pending = null; // 기다리는 일: 'save' | 'load' | 'remove'
let turn = 0; // 기다리는 사이 그만둔 일의 답을 버리는 번호
let blockedUntil = 0;

const now = () => pack({ values, texts, changes, debts });
const hasInput = () => Boolean(emptyFields().length < NEEDED.length || values.ownIncome || values.spouseIncome || changes.length || debts.length);
const untouched = () => now() === pack({ values: INITIAL, texts: initialTexts(), changes: [], debts: [] });
const clock = (time) => new Date(time).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
const savedTime = (time) => `${new Date(time).getMonth() + 1}월 ${new Date(time).getDate()}일 ${clock(time)}`;
const saveHome = () => ($('#save-open') ?? $('#load-open'));

function setLink(next) {
  link = next;
  try {
    if (next) localStorage.setItem(LINK_KEY, JSON.stringify(next));
    else localStorage.removeItem(LINK_KEY);
  } catch { /* 저장을 막은 브라우저 */ }
}
function loadLink() {
  try {
    const { name, pin, data, savedAt } = JSON.parse(localStorage.getItem(LINK_KEY));
    if (validId(name, pin) && Number.isFinite(savedAt)) link = { name, pin, data, savedAt };
  } catch { /* 기억한 것이 없거나 읽을 수 없으면 이어지지 않은 상태 */ }
}

// busy가 있으면 버튼 글자 대신 진행 표시를 보여 줘요. 초점을 잃지 않게 disabled는 쓰지 않아요.
function setButton(button, text, busy = '') {
  button.toggleAttribute('data-loading', Boolean(busy));
  button.setAttribute('aria-busy', Boolean(busy));
  button.setAttribute('aria-disabled', Boolean(busy));
  button.innerHTML = busy ? `<span class="seed-progress-circle__root seed-progress-circle__root--size_inherit seed-progress-circle__root--tone_inherit" role="progressbar" aria-label="${busy}" data-progress-state="indeterminate"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle class="seed-progress-circle__track" cx="12" cy="12" r="10" fill="none" stroke-width="2.5"/><circle class="seed-progress-circle__range" data-progress-state="indeterminate" cx="12" cy="12" r="10" fill="none" stroke-width="2.5" stroke-dasharray="20 60"/></svg></span>` : text;
}

function renderSave() {
  if (!SAVE_ENABLED) return;
  const box = $('#save-body');
  const focused = box.contains(document.activeElement) && document.activeElement.id;
  const name = link && `‘${escape(link.name)}’ 이름으로`;
  box.innerHTML = link
    ? `<p class="save-status">${now() === link.data ? `지금 값은 이 브라우저에서 ${name} 마지막에 저장하거나 불러온 값과 같아요.` : `${name} 저장한 뒤 바꾼 값이 있어요. 다시 저장해야 다른 기기에서도 바뀐 값을 불러올 수 있어요.`}</p>
      <p class="fineprint">${savedTime(link.savedAt)}에 저장</p>
      <div class="btns">${hasInput() ? action('resave', '다시 저장하기') : ''}${action('load-open', '불러오기')}</div>
      ${action('remove-open', '저장한 값 지우기', 'ghost', 'small')}`
    : `<dl class="save-info">
        <div><dt>저장하는 값</dt><dd>대출 조건, 금리 변경·중도상환, 연소득, 기존 대출을 모두 저장해요.</dd></div>
        <div><dt>불러올 수 있는 사람</dt><dd>이름과 숫자 4자리를 아는 사람만 불러올 수 있어요.</dd></div>
      </dl>
      <div class="btns">${hasInput() ? action('save-open', '저장하기') : ''}${action('load-open', '불러오기')}</div>`;
  if (pending) for (const button of box.querySelectorAll('button')) button.disabled = true;
  const saving = pending === 'save' && ($('#resave') ?? $('#save-open'));
  if (saving) {
    saving.disabled = false;
    setButton(saving, '', '저장하는 중');
  }
  if (focused) ($('#' + focused) ?? saveHome()).focus();
}

/* 저장 시트와 불러오기 시트. 칸이 같아서 하나를 함께 써요 */
let whoMode = 'save';
let whoNotice = null; // 시트 안에 알릴 결과. connect()의 결과 종류이거나 'broken'(저장값이 깨짐)
const PIN_DESC = '잊으면 되찾을 수 없어요. 그때는 새 숫자로 다시 저장하면 돼요. 카드 비밀번호처럼 다른 곳에서 쓰는 숫자는 쓰지 마세요.';

function noticeHtml() {
  const saving = whoMode === 'save';
  if (whoNotice === 'blocked') {
    const minutes = Math.max(1, Math.ceil((blockedUntil - Date.now()) / 60000));
    const from = clock(Math.ceil(blockedUntil / 60000) * 60000);
    return callout('critical', `${from}부터 다시 ${saving ? '저장할' : '불러올'} 수 있어요. 그동안에도 계산기는 그대로 쓸 수 있어요.`,
      `${saving ? '짧은 시간에 여러 번 시도해서' : '불러오기를 여러 번 실패해서'} ${minutes}분 동안 막아 두었어요`);
  }
  const [title, text] = {
    exists: ['이 이름과 숫자로 저장해 둔 값이 이미 있어요', '내가 저장한 값이면 지금 값으로 바꿔 저장할 수 있어요. 바꾸면 전에 저장한 값은 사라져요. 내 값이 아니면 숫자를 바꿔 주세요.'],
    unavailable: ['저장하는 곳에 연결되지 않았어요', '인터넷에 연결돼 있는지 확인하고 다시 눌러 주세요. 넣은 값은 이 브라우저에 그대로 남아 있어서 계산기는 계속 쓸 수 있어요.'],
    mismatch: ['이 이름과 숫자로 저장해 둔 값을 찾지 못했어요', '저장할 때 넣은 이름과 숫자 4자리를 그대로 넣었는지 확인해 주세요. 숫자를 잊었다면 되찾을 수 없어서, 값을 다시 넣고 새 숫자로 저장해야 해요.'],
    broken: ['저장해 둔 값을 읽을 수 없어요', '지금 화면의 값은 그대로예요. 값을 다시 넣고 같은 이름과 숫자로 저장하면 새 값으로 바꿀 수 있어요.'],
  }[whoNotice];
  return callout('warning', text, title);
}
function renderWho() {
  const saving = whoMode === 'save';
  const busy = pending === whoMode;
  const blocked = whoNotice === 'blocked';
  $('#who-notice').innerHTML = whoNotice ? noticeHtml() : '';
  $('#who-change').hidden = whoNotice !== 'exists';
  setButton($('#who-submit'), whoNotice === 'exists' ? '지금 값으로 바꾸기' : `${whoNotice === 'unavailable' ? '다시 ' : ''}${saving ? '저장하기' : '불러오기'}`,
    busy && (saving ? '저장하는 중' : '불러오는 중'));
  if (blocked && $('#who-submit').matches(':focus')) $('#who-sheet .seed-bottom-sheet__closeButton').focus();
  $('#who-submit').disabled = blocked;
  if (busy && !$('#who-submit').matches(':focus')) $('#who-submit').focus(); // 꺼지는 칸에서 초점을 잃지 않게
  for (const name of ['who-name', 'who-pin']) $('#' + name).disabled = busy || blocked;
}
function showWhoErrors(errors = {}) {
  const saving = whoMode === 'save';
  showFooter('who-name', errors.name, saving && '실명이 아니어도 돼요. 불러올 때 똑같이 넣어야 해요.');
  showFooter('who-pin', errors.pin, saving && PIN_DESC);
}
// 칸을 고치면 앞 결과 알림을 지워요. 특히 '지금 값으로 바꾸기'가 다른 이름·숫자에 남아 있으면 안 돼요.
function clearWho() {
  whoNotice = null;
  showWhoErrors();
  renderWho();
}
function savedItems() {
  return [emptyFields().length < NEEDED.length && '대출 조건', changes.length && `금리 변경·중도상환 ${changes.length}건`,
    (values.ownIncome || values.spouseIncome) && '연소득', debts.length && `기존 대출 ${debts.length}건`].filter(Boolean).join(', ');
}
function openWho(mode, returnTo, notice = null) {
  if (pending) return;
  whoMode = mode;
  whoNotice = blockedUntil > Date.now() ? 'blocked' : notice;
  opener = returnTo;
  $('#who-title').textContent = mode === 'save' ? '이름과 숫자 4자리로 저장하기' : '저장해 둔 값 불러오기';
  $('#who-lead').textContent = mode === 'save' ? `저장하는 값: ${savedItems()}` : '저장할 때 넣은 이름과 숫자 4자리를 넣어요.';
  $('#who-name').value = link?.name ?? '';
  $('#who-pin').value = link?.pin ?? '';
  showWhoErrors();
  renderWho();
  $('#who-sheet').showModal();
  if (whoNotice !== 'blocked') $('#who-name').focus();
}
function submitWho(event) {
  event.preventDefault();
  if (pending || whoNotice === 'blocked') return;
  const name = $('#who-name').value.trim();
  const pin = $('#who-pin').value.trim();
  const errors = { name: !validId(name, '0000') && '이름을 넣어 주세요.', pin: !validId('이름', pin) && '숫자 4자리를 넣어 주세요.' };
  showWhoErrors(errors);
  if (errors.name || errors.pin) return $(errors.name ? '#who-name' : '#who-pin').focus();
  if (whoMode === 'load') loadFrom(name, pin);
  else saveAs(name, pin, whoNotice === 'exists');
}

function block(retryAt) {
  blockedUntil = retryAt ?? Date.now() + 10 * 60 * 1000;
  setTimeout(() => {
    if (whoNotice !== 'blocked' || blockedUntil > Date.now()) return;
    whoNotice = null;
    renderWho();
  }, blockedUntil - Date.now() + 100);
}
// 기다리는 동안 화면을 막지 않고, 그 사이 그만둔 일이면 null을 돌려줘요.
async function wait(kind, ask) {
  const mine = ++turn;
  pending = kind;
  whoNotice = null;
  renderWho();
  renderSave();
  const answer = await ask();
  if (mine !== turn) return null;
  pending = null;
  if (answer.status === 'blocked') block(answer.retryAt);
  return answer;
}

async function saveAs(name, pin, replace = false) {
  const state = { values, texts, changes, debts };
  const data = now();
  const fromSheet = $('#who-sheet').open;
  const linked = link?.name === name && link.pin === pin;
  const overwrite = replace || linked;
  const since = replace ? undefined : link?.savedAt; // 그 사이 다른 기기에서 저장했으면 묻지 않고 덮어쓰지 않게
  const answer = await wait('save', async () => {
    const first = await storage.save(name, pin, state, overwrite ? { overwrite, since } : {});
    // 다른 기기에서 지웠으면 덮어쓸 것이 없어요. 저장을 눌렀으니 새로 저장해요.
    return overwrite && first.status === 'mismatch' ? storage.save(name, pin, JSON.parse(data)) : first;
  });
  if (!answer) return;
  if (answer.status === 'ok') {
    setLink({ name, pin, data, savedAt: answer.savedAt });
    renderSave();
    if (fromSheet && $('#who-sheet').open) {
      opener = () => $('#resave') ?? saveHome();
      $('#who-sheet').close();
    }
    return showSnackbar('#load-open', '저장했어요. 다른 기기에서 같은 이름과 숫자로 불러올 수 있어요.');
  }
  renderSave();
  if ($('#who-sheet').open) {
    whoNotice = answer.status;
    renderWho();
  } else if (!fromSheet && !$('dialog[open]')) openWho('save', () => $('#resave') ?? saveHome(), answer.status);
  else showSnackbar('#load-open', '저장하지 못했어요. 저장하기를 다시 눌러 주세요.');
}

async function loadFrom(name, pin) {
  const answer = await wait('load', () => storage.load(name, pin));
  if (!answer) return;
  renderSave();
  if (!answer.data) {
    whoNotice = answer.status === 'ok' ? 'broken' : answer.status;
    return renderWho();
  }
  const found = { name, pin, ...answer };
  $('#who-sheet').close();
  // 지금 값이 이미 저장돼 있거나 불러온 값과 같으면 잃을 것이 없어서 묻지 않아요.
  if (untouched() || now() === link?.data || now() === pack(found.data)) return applyLoaded(found);
  const when = Number.isFinite(found.savedAt) ? ` ${savedTime(found.savedAt)}에` : '';
  openConfirm('저장해 둔 값으로 바꿀까요?', `지금 넣은 값은 지워지고, ‘${name}’ 이름으로${when} 저장한 값으로 바뀌어요.`, '바꾸기', () => {
    applyLoaded(found);
    $('#confirm-dialog').close();
  });
}
function applyLoaded({ name, pin, data, savedAt }) {
  ({ values, texts, changes, debts } = data);
  fallback = values;
  revealed = new Set(Object.keys(FIELDS));
  fillInputs();
  update();
  save();
  setLink({ name, pin, data: now(), savedAt: savedAt ?? Date.now() });
  renderSave();
  speak();
  showSnackbar('#load-open', `‘${escape(name)}’ 이름으로 저장해 둔 값을 불러왔어요.`);
}

let confirmed; // 확인 창에서 고르면 할 일
function openConfirm(title, text, ok, run) {
  $('#confirm-title').textContent = title;
  $('#confirm-desc').textContent = text;
  setButton($('#confirm-ok'), ok);
  confirmed = run;
  $('#confirm-dialog').showModal();
  $('#confirm-cancel').focus();
}
function openRemove() {
  opener = () => $('#remove-open') ?? saveHome();
  openConfirm('저장해 둔 값을 지울까요?', `‘${link.name}’ 이름으로 저장해 둔 값을 지우면 다른 기기에서 불러올 수 없어요. 이 브라우저에 넣은 값은 그대로 남아요.`, '지우기', removeSaved);
}
async function removeSaved() {
  if (pending) return;
  setButton($('#confirm-ok'), '', '지우는 중');
  const answer = await wait('remove', () => storage.remove(link.name, link.pin));
  if (!answer) return;
  if (answer.status === 'ok' || answer.status === 'mismatch') setLink(null);
  renderSave();
  $('#confirm-dialog').close();
  showSnackbar('#load-open', {
    ok: '저장해 둔 값을 지웠어요. 이 브라우저의 값은 그대로예요.',
    mismatch: '저장해 둔 값이 이미 없어요. 이 브라우저의 값은 그대로예요.',
    blocked: `짧은 시간에 여러 번 시도해서 지우지 못했어요. ${clock(Math.ceil(blockedUntil / 60000) * 60000)}부터 다시 지울 수 있어요.`,
  }[answer.status] ?? '저장하는 곳에 연결되지 않아 지우지 못했어요.');
}

/* ── 시작 ── */
for (const [name, field] of Object.entries({ ...FIELDS, ...SHEET_FIELDS })) mountField(name, field);
for (const name of ['date', 'month', 'memo']) $(`#${name}-desc`).parentElement.hidden = true;
$('#months').setAttribute('aria-describedby', 'months-desc months-note');
for (const name of ['date', 'month']) $('#' + name).setAttribute('aria-describedby', 'when-error when-desc');
mountSegment('basis', '소득 기준', { individual: '개인', couple: '부부합산' }, (value) => { values = { ...values, basis: value }; commit(); });
mountSegment('sector', '빌리는 곳', { bank: '1금융 40%', nonbank: '2금융 50%' }, (value) => { values = { ...values, sector: value }; commit(); });
mountSegment('method', '달별 내역 방식', METHODS, (value) => { method = value; renderTable(); });
mountSegment('type', '변경 종류', TYPES, (value) => { type = value; renderSheetType(); showWhen(false); });
setSegment('method', method);

load();
if (SAVE_ENABLED) loadLink();
$('.a-save').hidden = !SAVE_ENABLED;
fallback = values;
revealed = new Set(Object.keys(FIELDS));
fillInputs();
update();
Object.keys(FIELDS).forEach(bindField);

$('#changes').addEventListener('click', (event) => {
  const target = event.target.closest('button');
  if (!target) return;
  if (target.id === 'add') openSheet(null, () => $('#add'));
  else openSheet(changes[target.dataset.edit], () => target);
});
$('#debts').addEventListener('click', (event) => {
  const target = event.target.closest('button');
  if (!target) return;
  if (target.id === 'add-debt') openDebtSheet(null, () => $('#add-debt'));
  else openDebtSheet(debts[target.dataset.editDebt], () => target);
});
// 누르거나 스페이스·Enter로 고르면 바로 다음 단계로 가요. 화살표는 종류 사이를 옮겨 다니기만 해요.
let arrowing = false;
$('#debt-kinds').addEventListener('keydown', (event) => {
  arrowing = event.key.startsWith('Arrow');
  if ((event.key === 'Enter' || event.key === ' ') && event.target.name === 'debt-type') { // 이미 고른 것은 스페이스를 눌러도 click이 오지 않아요
    event.preventDefault();
    pickDebtKind(event.target);
  }
});
$('#debt-kinds').addEventListener('pointerdown', () => { arrowing = false; });
$('#debt-kinds').addEventListener('click', (event) => {
  if (event.target.name !== 'debt-type') return;
  if (!arrowing) return pickDebtKind(event.target);
  for (const input of document.querySelectorAll('[name="debt-type"]')) {
    for (const part of [input.parentElement, ...input.parentElement.querySelectorAll('[class*="seed-radiomark"]')]) part.toggleAttribute('data-checked', input.checked);
  }
});
$('#debt-sheet form').addEventListener('submit', submitDebt);
$('#debt-remove').addEventListener('click', removeDebt);
$('#date').addEventListener('input', () => {
  const picked = $('#date').value;
  $('#month').value = /^\d{4}-\d{2}$/.test(picked) ? monthNumber(picked) - monthNumber(values.startMonth) + 1 : '';
  showWhen(false);
});
$('#month').addEventListener('input', () => {
  const month = sheetMonth();
  $('#date').value = month >= 1 && month <= lastMonth() ? monthValue(monthNumber(values.startMonth) + month - 1) : '';
  showWhen(false);
});
for (const name of ['date', 'month']) $('#' + name).addEventListener('change', () => { if ($('#month').value !== '') showWhen(true); });
$('#sheet form').addEventListener('submit', submitSheet);
$('#remove').addEventListener('click', removeChange);
$('#reset').addEventListener('click', openReset);
$('#reset-confirm').addEventListener('click', reset);
$('#summary').addEventListener('click', (event) => {
  const id = event.target.closest('button')?.id;
  if (id === 'load-open2') openWho('load', () => $('#load-open2') ?? $('#summary-title'));
  if (id !== 'to-cond') return;
  $('.a-cond').scrollIntoView();
  $('#' + emptyFields()[0]).focus({ preventScroll: true });
});
$('#save-body').addEventListener('click', (event) => {
  const id = event.target.closest('button')?.id;
  if (id === 'save-open') openWho('save', saveHome);
  if (id === 'load-open') openWho('load', saveHome);
  if (id === 'resave' && !pending) saveAs(link.name, link.pin);
  if (id === 'remove-open') openRemove();
});
$('#who-sheet form').addEventListener('submit', submitWho);
$('#who-change').addEventListener('click', () => {
  $('#who-pin').value = '';
  clearWho();
  $('#who-pin').focus();
});
for (const name of ['who-name', 'who-pin']) $('#' + name).addEventListener('input', clearWho);
$('#who-sheet').addEventListener('close', () => {
  if (pending !== 'load') return;
  turn++; // 불러오는 중에 닫으면 받은 값을 쓰지 않아요
  pending = null;
  renderSave();
});
$('#confirm-ok').addEventListener('click', () => confirmed());
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
  });
  dialog.addEventListener('close', () => opener?.()?.focus());
}
$('#table-toggle').addEventListener('click', () => openTable(!tableOpen()));
$('#to-table').addEventListener('click', () => {
  openTable(true);
  $('#table').scrollIntoView();
  $('#table-toggle').focus({ preventScroll: true });
});

// 휴대폰 폭: 요약 제목이 위로 사라지면 총 이자 차이를 화면 위에 붙여 둬요.
const placeMini = () => {
  $('#mini').classList.toggle('on', $('#app').clientWidth < 900 && $('#summary-title').getBoundingClientRect().bottom < 56);
};
addEventListener('scroll', placeMini, { passive: true });
addEventListener('resize', () => { renderCharts(); placeMini(); });
