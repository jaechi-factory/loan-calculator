// 화면: 답을 받고 결과를 그려요. 답을 읽고 계산하는 일은 answers.js가 해요. 바뀐 곳만 바꿔서 초점과 커서가 그대로 남아요.
import { byYear } from './calc.js';
import { DEBT_FIELDS, DEBT_NAMES, PRICES, RATE, blankAnswers, debtFields, debtYearly, evaluate, josa, listPrice, money, range, readDebt, restore } from './answers.js';

const $ = (selector) => document.querySelector(selector);
const icon = (path, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const PLUS = icon('<path d="M12 5v14M5 12h14"/>', 'ico ico-s');
const DOWN = icon('<path d="m6 9 6 6 6-6"/>');
const RIGHT = icon('<path d="m9 18 6-6-6-6"/>');
const YES = icon('<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>', 'ico ico-s');
const NO = icon('<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>', 'ico ico-s');

const QUESTIONS = {
  price: { label: '분양가', suffix: '만 원' },
  deposit: { label: '계약금', suffix: '만 원' },
  income: { label: '내 연소득', suffix: '만 원', tag: '세금 떼기 전' },
  spouseIncome: { label: '배우자 연소득', suffix: '만 원', tag: '세금 떼기 전' },
  rate: { label: '예상금리', suffix: '%' },
  loan: { label: '이 중에서 얼마를 대출받을까요?', suffix: '만 원', hint: 'done', action: '<button type="button" id="loan-max" class="seed-action-button seed-action-button--variant_neutralWeak seed-action-button--size_large seed-action-button--layout_withText seed-action-button--size_large-layout_withText">전액받기</button>' },
};
const RATE_DESC = `${RATE}%를 먼저 넣어 뒀어요. 안내받은 금리로 바꿔 보세요.`;
const PRICE_DESC = '공고 분양가예요. 발코니 확장비와 옵션은 빠져 있어요.';
const CHOICES = ['floor', 'spouse', 'debt']; // 골라서 답하는 질문. 타입은 늘 골라져 있어요
// 넣는 값이나 결과가 달라지는 대출에만 있는 안내
const NOTICES = {
  마이너스통장: '쓰지 않은 돈까지 한도 전체를 빌린 것으로 계산해요.',
  전세자금대출: '원금은 빼고 이자만 계산해요. 입주하면서 갚을 예정이어도 대출 심사 때 남아 있으면 이자가 들어갈 수 있어요.',
  예적금담보대출: '원금은 빼고 이자만 계산해요.',
  보험약관대출: '원금은 빼고 이자만 계산해요.',
  '다른 주택담보대출': "만기에 한 번에 갚는 대출이면 '카드론·그 밖의 대출'에 넣어 주세요.",
  '카드론·그 밖의 대출': '만기에 한 번에 갚는 담보대출은 은행에 물어본 1년 금액을 넣어 주세요.',
};
// 10판까지 넣은 대출은 어느 이름인지 몰라서 그때 이름으로 보여요
const OLD_NAMES = { interestOnly: '전세자금·예적금담보·보험약관대출', monthly: '매달 갚는 대출' };
const debtName = ({ name, type }) => name ?? OLD_NAMES[type];
const WHO = { me: '내 대출', spouse: '배우자 대출' };

/* ── 상태 ── */
const STORAGE_KEY = 'mortgage-calculator'; // 옛 판과 같은 이름이라, 옛 값은 새 답을 넣으면 덮여요
let answers = blankAnswers();
let state; // evaluate()의 결과
let asked = false; // 다음을 눌렀는데 빠진 답이 있을 때만 빈칸을 알려요
let term = 30; // 연도별로 보기의 만기
let openYear = null;

function save() {
  try {
    if (JSON.stringify(answers) === JSON.stringify(blankAnswers())) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(answers));
  } catch { /* 저장을 막은 브라우저에서도 계산은 돼요 */ }
}
function load() {
  try {
    return restore(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

/* ── 그리기 조각 ── */
const drawn = new WeakMap();
function setHtml(element, html) {
  if (drawn.get(element) === html) return;
  drawn.set(element, html);
  element.innerHTML = html;
}
const button = (text, size, attributes) =>
  `<button type="button" class="seed-action-button seed-action-button--variant_neutralWeak seed-action-button--size_${size} seed-action-button--layout_withText seed-action-button--size_${size}-layout_withText" ${attributes}>${PLUS}${text}</button>`;

const fieldHtml = (id, { label, suffix, tag, hint = 'next', action }) => {
  const look = (part) => `seed-text-input__${part} seed-text-input__${part}--variant_outline seed-text-input__${part}--variant_outline-size_large`;
  const mode = suffix === '%' || suffix === '년' ? 'decimal' : 'numeric';
  const input = `<div class="${look('root')}"><input id="${id}" class="${look('value')}" type="text" inputmode="${mode}" enterkeyhint="${hint}" autocomplete="off"><span class="${look('suffixText')}">${suffix}</span></div>`;
  return `<div class="seed-field__root">
    <div class="seed-field__header"><label class="seed-field-label__root seed-field-label__root--weight_medium" for="${id}">${label}${tag ? ` <span class="seed-field-label__indicatorText">${tag}</span>` : ''}</label></div>
    ${action ? `<div class="with-action">${input}${action}</div>` : input}
    <div class="seed-field__footer" id="${id}-desc" hidden><span></span><span class="seed-field__description more"></span></div></div>`;
};
// 칸 아래 글: 오류가 있으면 오류, 없으면 설명
function describe(id, error, desc, more = '') {
  const input = $('#' + id);
  const footer = $(`#${id}-desc`);
  const text = error || desc || more;
  input.parentElement.toggleAttribute('data-invalid', Boolean(error));
  if (error) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
  if (text) input.setAttribute('aria-describedby', footer.id);
  else input.removeAttribute('aria-describedby');
  footer.hidden = !text;
  footer.firstChild.className = error ? 'seed-field__errorMessage' : 'seed-field__description';
  footer.firstChild.textContent = error || desc;
  footer.firstChild.hidden = !(error || desc);
  footer.lastChild.textContent = error ? '' : more;
  footer.lastChild.hidden = Boolean(error) || !more;
}
// 금액에 쉼표를 넣고, 커서는 같은 숫자 뒤에 그대로 둬요.
function groupDigits(input) {
  const digits = input.value.replace(/[,\s]/g, '');
  if (!/^\d+$/.test(digits)) return;
  const before = input.value.slice(0, input.selectionStart).replace(/\D/g, '').length;
  const grouped = digits.replace(/\B(?=(\d{3})+$)/g, ',');
  if (input.value === grouped) return;
  input.value = grouped;
  let caret = 0;
  for (let seen = 0; seen < before; caret++) if (grouped[caret] !== ',') seen++;
  input.setSelectionRange(caret, caret);
}

// 하나 고르기. segment는 SEED SegmentedControl, box는 SEED SelectBox 모양이에요.
const segment = (name, value, text) => `<label class="seed-segmented-control__item"><input class="sr" type="radio" name="${name}" value="${value}">${text}</label>`;
const box = (name, value, text) => `<label class="seed-select-box__root"><input class="sr" type="radio" name="${name}" value="${value}"><span class="seed-select-box__label" data-text="${text}">${text}</span></label>`;
function mountChoice(name, labelId, className, html, onChange) {
  const root = $(`[data-choice="${name}"]`);
  root.className = className;
  root.dataset.ssr = ''; // SEED가 고른 칸의 바탕을 CSS만으로 그리게 해요
  root.setAttribute('role', 'radiogroup');
  root.setAttribute('aria-labelledby', labelId);
  setHtml(root, html);
  root.addEventListener('change', (event) => onChange(event.target.value, event.target));
}
function setChoice(name, value) {
  for (const input of document.querySelectorAll(`[name="${name}"]`)) {
    input.checked = input.value === String(value);
    input.parentElement.toggleAttribute('data-checked', input.checked);
  }
}
const isOpen = (id) => $('#' + id).getAttribute('aria-expanded') === 'true';
function setOpen(id, open) {
  $('#' + id).setAttribute('aria-expanded', open);
  $(`#${id}-panel`).hidden = !open;
  for (const part of $('#' + id).closest('.seed-accordion__item').parentElement.querySelectorAll('[data-state]')) part.dataset.state = open ? 'open' : 'closed';
}

/* ── 질문 ── */
const placeOf = (name) => $(name === 'debts' ? '#debts-me' : `[data-field="${name}"], [data-choice="${name}"]`);
function renderQuestions() {
  document.querySelectorAll('.card').forEach((card) => {
    const index = Number(card.id.slice(-1));
    card.hidden = index > answers.opened;
    const next = card.querySelector('[data-next]');
    if (next) next.hidden = index < answers.opened;
  });
  // 다음 카드를 연 뒤 층이 비면 결과가 사라지는 까닭이라, 다음을 누르지 않아도 알려요
  const { floor } = state.missing;
  const missing = asked ? state.missing : answers.opened > 0 && floor ? { floor } : {};
  for (const [field, { suffix }] of Object.entries(QUESTIONS)) {
    const { error, value } = state.fields[field];
    const read = value !== undefined && suffix === '만 원' ? money(value) : '';
    let more = '';
    if (field === 'price' && value === listPrice(answers) * 10000) more = PRICE_DESC;
    if (field === 'rate' && Number(answers.rate) === Number(RATE)) more = RATE_DESC;
    if (field === 'loan' && value === undefined && state.remaining !== null) more = `앞으로 내야 할 돈 ${money(state.remaining)}에서 내 돈으로 낼 만큼을 뺀 금액을 넣어 보세요.`;
    describe(field, error ?? missing[field], read, more);
  }
  setChoice('type', answers.type);
  setHtml($('[data-choice="floor"]'), Object.keys(PRICES[answers.type]).map((floor) => box('floor', floor, floor)).join(''));
  for (const name of CHOICES) {
    setChoice(name, answers[name]);
    showError(name, missing[name]);
  }
  showError('debts', missing.debts);

  const couple = answers.spouse === 'yes';
  const spouseDebts = answers.debts.filter(({ who }) => who === 'spouse').length;
  $('#spouse-income').hidden = !couple;
  $('#spouse-kept').hidden = answers.spouse !== 'no' || (answers.spouseIncome === '' && !spouseDebts);
  $('#spouse-kept').textContent = `넣어 둔 배우자 연소득${spouseDebts ? `과 배우자 대출 ${spouseDebts}건` : ''}은 지우지 않고 계산에서만 뺐어요.`;

  for (const who of ['me', 'spouse']) {
    $('#debts-' + who).hidden = answers.debt !== 'yes' || (who === 'spouse' && !couple);
    setHtml($('#debts-' + who), debtsHtml(who));
  }
  $('#loan-question').hidden = state.noIncome;
  $('#loan-max').disabled = !state.max?.top.max;
  $('[data-turn]')?.removeAttribute('data-turn');
  if (state.turn) placeOf(state.turn).setAttribute('data-turn', '');
  $('#spouse-why').hidden = answers.spouse !== null; // 답한 뒤에는 쓸모가 끝난 안내예요
  const blank = JSON.stringify(answers) === JSON.stringify(blankAnswers());
  $('#lead').hidden = !blank;
  $('#clear').hidden = $('#foot').hidden = blank;
}

// 고르는 질문 아래 오류
function showError(name, message = '') {
  $(`#${name}-error`).hidden = !message;
  $(`#${name}-error`).textContent = message;
  const group = $(`[data-choice="${name}"]`);
  if (message) group?.setAttribute('aria-describedby', `${name}-error`);
  else group?.removeAttribute('aria-describedby');
}

function debtDetail(debt) {
  const { texts } = debt;
  const amount = (field) => money(DEBT_FIELDS[field].read(texts[field]).value);
  const yearly = `1년에 ${money(debtYearly(debt))}으로 계산`;
  if (debt.type === 'overdraft') return `한도 ${amount('limit')} · 연 ${texts.rate}% · ${yearly}`;
  if (debt.type === 'monthly') return `매달 ${amount('monthlyPayment')} · 남은 ${texts.monthsLeft}개월 · ${yearly}`;
  if (debt.type === 'other') return yearly;
  return `남은 ${amount('balance')} · 연 ${texts.rate}% · ${{ creditBullet: '만기에 한 번에 · ', creditInstallment: `매달 나눠서 ${texts.termYears}년 · ` }[debt.type] ?? ''}${yearly}`;
}
function debtsHtml(who) {
  const items = answers.debts.map((debt, index) => ({ debt, index })).filter(({ debt }) => debt.who === who);
  const title = `<div class="seed-list-header seed-list-header--variant_boldSolid"><span>${WHO[who]}</span>${items.length ? button('넣기', 'small', `data-add="${who}" aria-label="${WHO[who]} 넣기"`) : ''}</div>`;
  if (!items.length) return `${title}<div class="add-wide">${button(`${WHO[who]} 넣기`, 'large', `data-add="${who}"`)}</div>`;
  return `${title}<ul class="list">${items.map(({ debt, index }) => `<li><button type="button" class="seed-list-item__root" data-debt="${index}">
    <span class="seed-list-item__content"><span class="seed-list-item__title">${debtName(debt)}</span><span class="seed-list-item__detail">${debtDetail(debt)}</span></span>
    <span class="seed-list-item__suffix">${RIGHT}<span class="sr">고치기</span></span></button></li>`).join('')}</ul>`;
}

/* ── 결과 ── */
function renderResults() {
  const { remaining, max, loan } = state;
  $('#remaining').hidden = remaining === null;
  if (remaining !== null) $('#remaining b').textContent = money(remaining);
  $('#no-income').hidden = !state.noIncome;
  $('#max').hidden = !max;
  if (max) setHtml($('#max-cases'), maxHtml());
  $('#loan-result').hidden = !loan;
  if (loan) {
    setHtml($('#own'), ownHtml());
    setHtml($('#pay-body'), payHtml());
    renderYears();
  }
  $('#mini').hidden = !max;
  if (max) {
    const [lead, result] = summary();
    setHtml($('#mini-text'), `<span class="seed-page-banner__title seed-page-banner__title--tone_neutral-variant_weak">${lead}</span>&nbsp;<span class="seed-page-banner__description seed-page-banner__description--tone_neutral-variant_weak"><b>${result}</b></span>`);
  }
}
// 맨 위 줄과 화면 읽기 알림이 함께 쓰는 한 문장: [앞부분, 결과]
function summary() {
  const { max, loan } = state;
  if (!loan) return ['최대 빌릴 수 있는 돈', max.range];
  const amount = money(loan.principal);
  if (loan.allBlocked) return [`${josa(amount, '은', '는')} 빌릴 수 없어요.`, `최대 ${money(max.top.max)}까지예요.`];
  const first = loan.terms.flatMap(({ equalPayment, equalPrincipal }) => [equalPayment.summary.firstPayment, equalPrincipal.summary.firstPayment]);
  const blocked = loan.blocked.length ? ` ${josa(loan.blocked.join(', '), '은', '는')} 빌릴 수 없어요.` : '';
  return [`${amount} 빌리면`, `첫 달에 ${range(first)}을 내요.${blocked}`];
}
const LENDERS = [['bank', '1금융', '은행', 40], ['nonbank', '2금융', '저축은행·보험사 등', 50]];
function maxHtml() {
  const { remaining, market, ceiling, max: { cases, less } } = state;
  const capped = cases.filter(({ byIncome, max }) => byIncome > max);
  // 금융사마다 카드 하나, 만기마다 한 줄. 금액이 같아도 모양은 늘 같아요.
  const lender = ([sector, name, who, limit]) => `<div class="lender"><div class="lender-title"><h4><b>${name}</b> <span>${who}</span></h4><span class="limit">DSR ${limit}%까지</span></div>
    <dl>${cases.filter((one) => one.sector === sector).map(({ years, max }) => `<div><dt>${years}년 만기</dt><dd>${money(max)}</dd></div>`).join('')}</dl></div>`;
  const cappedNames = LENDERS.flatMap(([sector, name]) => {
    const own = capped.filter((one) => one.sector === sector);
    return own.length === 2 ? name : own.map((one) => one.name);
  });
  const byMarket = capped.length > 0 && ceiling.amount < remaining;
  const deal = `${market.from ? `${market.type} 타입은 실거래가를 찾지 못해서, 면적이 거의 같은 ${market.from} 타입에서 2층을 뺀` : `2층을 뺀 ${market.type} 타입의`} 최근 실거래가 ${money(market.price)}(${market.month})을 시세로 봤어요.`;
  // 내 금액이 줄어든 까닭만 펼친 채로 보여요. 해당할 때만 있어요.
  const reasons = [
    less.length && `갚고 있는 대출 때문에 최대 금액이 <b class="minus">${range(less)}</b> 줄었어요.`,
    capped.length && `${capped.length === cases.length ? '' : `${josa(cappedNames.join(', '), '은', '는')} `}소득으로는 ${capped.length === 1 ? `${money(capped[0].byIncome)}까지 되지만` : '더 빌릴 수 있지만'}, ${ceiling.name}${byMarket ? '인' : ''} ${money(ceiling.amount)}까지만 빌릴 수 있어요.`,
    byMarket && deal,
  ].filter(Boolean);
  // 시세로 줄지 않았으면 시세 이야기는 계산 기준에 접어 둬요
  const info = $('#market-info');
  info.hidden = byMarket;
  if (!byMarket) info.textContent = answers.floor === '2층' ? deal : `${deal} 시세의 70%는 ${money(market.limit)}이고, 시세 때문에 줄어든 금액은 없어요.`;
  const lowFloor = answers.floor === '2층' ? `<div class="seed-callout__root seed-callout__root--tone_warning"><div class="seed-callout__content"><span class="seed-callout__description seed-callout__description--tone_warning">2층은 시세가 더 낮을 수 있어서, 은행에서는 이 계산보다 적게 빌려줄 수 있어요.</span></div></div>` : '';
  return `<div class="lenders">${LENDERS.map(lender).join('')}</div>
    <p class="fine">DSR은 연소득에서 1년에 갚는 원금과 이자가 차지하는 비율이에요.</p>
    ${reasons.length ? `<ul class="bullets reasons">${reasons.map((one) => `<li>${one}</li>`).join('')}</ul>` : ''}${lowFloor}`;
}
function ownHtml() {
  const { max: { top }, loan } = state;
  if (!loan.allBlocked) return `<div class="res inline"><div class="line"><span>내 돈으로 준비할 돈</span><b>${money(loan.own)}</b></div></div>`;
  return `<div class="seed-callout__root seed-callout__root--tone_critical"><div class="seed-callout__content"><span class="seed-callout__title seed-callout__title--tone_critical">${josa(money(loan.principal), '은', '는')} 빌릴 수 없는 금액이에요.</span> <span class="seed-callout__description seed-callout__description--tone_critical">최대 빌릴 수 있는 돈은 ${top.max ? `${money(top.max)}(${top.name})이에요. 이 안에서 금액을 다시 정해 주세요.` : '0원이에요.'}</span></div></div>`;
}
function payHtml() {
  const { principal, allBlocked, terms } = state.loan;
  const verdict = ({ bank, nonbank }) => (nonbank
    ? `<p class="verdict">${YES}<span>${bank ? '1금융·2금융 모두' : '2금융에서만'} 빌릴 수 있어요</span></p>`
    : `<p class="verdict no">${NO}<span>1금융·2금융 모두 빌릴 수 없어요</span></p>`);
  const name = (method, text) => `<span class="swatch sw-${method}" aria-hidden="true"></span>${text}`;
  const names = [name('equalPayment', '원리금균등'), name('equalPrincipal', '원금균등')];
  // 좁은 화면에서는 '원'을, 글자를 아주 크게 키우면 칸 제목을 눈에만 숨기고 금액 앞의 이름을 보여요
  const row = (title, key, { equalPayment, equalPrincipal }, big = '') => `<tr${big}><th scope="row">${title}</th>${[equalPayment, equalPrincipal].map(({ summary }, i) => `<td><span class="pay-name" aria-hidden="true">${names[i]}</span>${money(summary[key]).replace(/\u00a0?원$/, '<span class="won">$&</span>')}</td>`).join('')}</tr>`;
  const card = (one) => `<div class="lender"><div class="lender-title"><h4 id="pay-${one.years}"><b>${one.years}년 만기</b></h4><span>DSR ${one.dsr}</span>${verdict(one)}</div>
    <table class="pay-table" aria-labelledby="pay-${one.years}"><thead><tr><td></td>${names.map((text) => `<th scope="col">${text}</th>`).join('')}</tr></thead>
    <tbody>${row('첫 달', 'firstPayment', one, ' class="big"')}${row('마지막 달', 'lastPayment', one, ' class="big"')}${row('총 이자', 'interest', one)}</tbody></table></div>`;
  return `${allBlocked ? `<p class="note">${josa(money(principal), '을', '를')} 빌린다고 가정한 계산이에요.</p>` : ''}<div class="terms">${terms.map(card).join('')}</div>`;
}

/* ── 연도별로 보기 ── */
const termResult = () => state.loan.terms.find(({ years }) => years === term);
const amounts = (...rows) => rows.flatMap(({ payment, principal, interest, closing }) => [payment, principal, interest, closing]).map((amount) => `<td>${money(amount).replace(/\u00a0?원$/, '')}</td>`).join('');
function renderYears() {
  if (!isOpen('years')) return;
  const { equalPayment, equalPrincipal } = termResult();
  const [level, falling] = [equalPayment, equalPrincipal].map(({ rows }) => byYear(rows));
  const html = level.map((row, i) => `<tr><th scope="row"><button type="button" class="yr" data-year="${i}" aria-expanded="false">${i + 1}년차${DOWN}</button></th>${amounts(row, falling[i])}</tr>`).join('');
  if (drawn.get($('#rows')) !== html) {
    setHtml($('#rows'), html);
    if (openYear !== null) showMonths();
  }
  $('#table').setAttribute('aria-label', `${term}년 만기 연도별 금액`);
  drawChart();
}
function showMonths() {
  const { equalPayment, equalPrincipal } = termResult();
  const [level, falling] = [equalPayment, equalPrincipal].map(({ rows }) => rows.slice(openYear * 12, openYear * 12 + 12));
  const year = $(`[data-year="${openYear}"]`);
  year.setAttribute('aria-expanded', 'true');
  year.closest('tr').insertAdjacentHTML('afterend', level.map((row, i) => `<tr class="mo"><th scope="row">${i + 1}번째 달</th>${amounts(row, falling[i])}</tr>`).join(''));
}
// 한 번에 한 해만 펼쳐요. 위쪽 해가 접혀도 누른 연차는 같은 자리에 있어요.
function toggleYear(year) {
  const top = year.getBoundingClientRect().top;
  const index = Number(year.dataset.year);
  document.querySelectorAll('.mo').forEach((row) => row.remove());
  if (openYear !== null) $(`[data-year="${openYear}"]`).setAttribute('aria-expanded', 'false');
  openYear = openYear === index ? null : index;
  if (openYear !== null) showMonths();
  $('#table').scrollTop += year.getBoundingClientRect().top - top;
}
function drawChart() {
  const svg = $('#chart');
  const { equalPayment, equalPrincipal } = termResult();
  const first = equalPrincipal.summary.firstPayment;
  const [width, height, left, bottom, top] = [svg.clientWidth, 180, 44, 22, 8];
  const highest = Math.max(first, equalPayment.summary.firstPayment);
  const last = term * 12 - 1;
  const x = (month) => left + ((width - left - 4) * month) / last;
  const y = (amount) => top + (height - top - bottom) * (1 - amount / (highest * 1.1));
  const line = (method, { rows }) => `<path class="${method}" d="${rows.slice(0, -1).map((row, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(row.payment).toFixed(1)}`).join('')}"/>`;
  const levels = [0, highest / 2, highest].map((amount) => `<line x1="${left}" x2="${width}" y1="${y(amount)}" y2="${y(amount)}"/><text x="${left - 6}" y="${y(amount) + 4}" text-anchor="end">${amount ? Math.round(amount / 10000).toLocaleString('ko-KR') + '만' : '0'}</text>`).join('');
  const years = Array.from({ length: term / 10 + 1 }, (_, i) => `<text x="${x(Math.min(last, i * 120))}" y="${height - 4}" text-anchor="middle">${i ? `${i * 10}년` : '시작'}</text>`).join('');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-label', `매달 내는 돈 그래프. 원금균등은 첫 달 ${money(first)}에서 마지막 달 ${money(equalPrincipal.summary.lastPayment)}으로 줄고, 원리금균등은 매달 ${money(equalPayment.summary.firstPayment)}으로 같아요.`);
  setHtml(svg, levels + years + line('equalPrincipal', equalPrincipal) + line('equalPayment', equalPayment));
}

/* ── 맨 위 결과 줄 ── */
let space = 0; // 제목 위에 비워 둔 높이
function fitSpace() {
  const height = $('#mini').offsetHeight;
  // 자리를 줄일 때 스크롤로 되돌릴 수 없으면(거의 맨 위) 그대로 둬요. 쓰던 칸이 올라가지 않게
  if (height >= space || scrollY >= space - height) {
    space = height;
    $('#mini-space').style.height = `${space}px`;
  }
  // 줄은 넘기는 사이에 켜질 수 있어서, 꺼져 있을 때도 높이만큼 여백을 둬요
  document.documentElement.style.scrollPaddingTop = `${height + 8}px`;
}
const pageTop = (element) => (element ? element.offsetTop + pageTop(element.offsetParent) : 0); // 움직이는 중에도 멈출 자리를 알려 줘요
function placeMini() {
  if (!state.max) return;
  const result = $(state.loan ? '#pay' : '#max');
  const top = pageTop(result) - scrollY;
  $('#mini').classList.toggle('on', top + result.offsetHeight < 40 || top > innerHeight - 40);
}
// 화면 맨 위로 올려요. 결과 줄이 켜지는 자리면 그 아래로 가요.
function bringUp(element) {
  scrollTo(0, pageTop(element) - 8);
  placeMini();
  if ($('#mini.on')) scrollBy(0, -$('#mini').offsetHeight);
}

// preventScroll을 쓰면 아이폰이 칸을 자판 위로 올려 주지 않아요. 대신 브라우저가 바로 옮긴 자리만 되돌리고, 옮기는 일은 부르는 쪽이 해요
function focusInPlace(element) {
  const y = scrollY;
  element.focus();
  scrollTo(0, y);
}

// 다 보이지 않으면 보일 만큼만 옮겨요. 옮겼으면 true
function keepInView(block) {
  const top = pageTop(block) - scrollY;
  const above = top - parseFloat(document.documentElement.style.scrollPaddingTop);
  const below = top + block.offsetHeight + 8 - innerHeight;
  const by = above < 0 ? above : Math.min(above, Math.max(0, below));
  scrollBy(0, by);
  return by !== 0;
}

/* ── 밀리는 움직임 ── */
// 자리는 바로 바꾸고, 옛 자리에서 미끄러져 오는 모습만 입혀요. 그래서 움직이는 중에 치고 눌러도 어긋나지 않아요.
const BLOCKS = '.card, .foot, .card > *, .q > *, #loan-result > *, .seed-field__footer';
let motions = [];
const settle = () => motions.forEach((motion) => motion.finish());
// 무엇이 보이는지. 이것이 그대로면 숫자만 바뀐 것이라 움직이지 않아요.
const shape = () => [...document.querySelectorAll('#main [id], .card > *, .more')].map(({ hidden }) => Number(hidden)).join('') + document.querySelectorAll('.list li, [name="floor"]').length + Boolean(state.loan?.allBlocked);
function measure() {
  return new Map([...document.querySelectorAll(BLOCKS)].filter((block) => block.getClientRects().length).map((block) => {
    const { top, height } = block.getBoundingClientRect();
    const { clipPath, opacity } = getComputedStyle(block);
    return [block, { top, height, clipPath, opacity, tail: parseFloat(getComputedStyle(block, '::before').bottom) || 0 }];
  }));
}
function glide(change) {
  if (!document.body.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  const seen = shape();
  const before = measure();
  const scrolled = change();
  if (shape() === seen && !scrolled) return;
  motions.forEach((motion) => motion.cancel());
  motions = [];
  const after = measure();
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--seed-${name}`).trim();
  const duration = token('duration-d6');
  const options = { duration: parseFloat(duration) * (duration.endsWith('ms') ? 1 : 1000), easing: token('timing-function-easing') };
  const move = (block, frames, more) => motions.push(block.animate(frames, { ...options, ...more }));

  // 새 카드는 앞 카드의 옛 아래 끝에서 올라와요. 맨 아래 안내는 새 카드를 따라와요.
  let rise = 0;
  const card = [...after.keys()].find((block) => block.matches('.card') && !before.has(block));
  if (card) {
    const { top, height, tail } = before.get(card.previousElementSibling);
    rise = top + height - tail + parseFloat(getComputedStyle(card).marginTop) - after.get(card).top;
    before.delete($('#foot'));
  }
  const shifts = new Map(); // 화면에서 옮겨 온 거리. 안쪽 덩어리는 바깥 덩어리가 옮긴 만큼을 빼요
  for (const [block, now] of after) {
    const was = before.get(block);
    const parent = block.parentElement.closest(BLOCKS);
    const outer = !parent;
    const shift = was ? was.top - now.top : outer ? rise : shifts.get(parent);
    shifts.set(block, Math.abs(shift) < 0.5 ? 0 : shift);
    const by = shifts.get(block) - (shifts.get(parent) ?? 0);
    const grown = now.height - (was?.height ?? 0);
    const frames = {};
    if (by) frames.transform = [`translateY(${by}px)`, 'none'];
    if (outer && was?.opacity !== '1') frames.opacity = [was?.opacity ?? 0, 1];
    // 새로 나타난 것은 아래 내용이 비켜난 만큼만 보여서 글자가 겹치지 않아요
    if (was && was.clipPath !== 'none') frames.clipPath = [was.clipPath, 'inset(-6px)'];
    else if (!outer && grown > 0.5 && (was ? !block.querySelector(BLOCKS) : before.has(parent))) frames.clipPath = [`inset(-6px -6px ${grown}px)`, 'inset(-6px)'];
    if (Object.keys(frames).length) move(block, frames);
    const tail = was && block.matches('.card') ? grown + was.tail : 0;
    if (Math.abs(tail) > 0.5) move(block, { bottom: [`${tail}px`, '0px'] }, { pseudoElement: '::before' });
  }
}

/* ── 다시 계산하기 ── */
// anchor는 지금 쓰는 칸이에요. 위에 있는 결과가 늘거나 줄어도 화면에서 같은 자리에 있게 해요.
function render(anchor) {
  const main = $('#main');
  const before = anchor.getBoundingClientRect();
  main.style.minHeight = `${main.offsetHeight + 9999}px`; // 스크롤로 되돌릴 자리를 잠깐 넉넉히 둬요
  state = evaluate(answers);
  renderQuestions();
  renderResults();
  fitSpace();
  const after = anchor.getBoundingClientRect();
  if (after.height) scrollBy(0, after.top - before.top);
  main.style.minHeight = `${innerHeight - main.getBoundingClientRect().top}px`;
  placeMini();
  save();
}
const update = (anchor = document.activeElement) => glide(() => render(anchor));
// 입력이 멈춘 뒤 바뀐 결과(틀렸으면 고칠 것)를 한 줄로 읽어 줘요.
let speaking;
function speak(field, filled = '') {
  clearTimeout(speaking);
  speaking = setTimeout(() => {
    const { fields, remaining, max } = state;
    let text = '';
    if (fields[field]?.error) text = fields[field].error;
    else if (field === 'price' || field === 'deposit') text = remaining === null ? $('#floor-error').textContent : `앞으로 내야 할 돈 ${money(remaining)}`;
    else if (max) text = summary().join(' ');
    $('#live').textContent = `${filled} ${text}`.trim();
  }, 700);
}

/* ── 고른 뒤 다음 칸으로 ── */
let tapped = false; // 마지막에 누르거나 터치했는지. 키보드로 고르는 동안에는 초점을 옮기지 않아요
addEventListener('pointerdown', () => { tapped = true; }, true);
addEventListener('keydown', () => { tapped = false; }, true);
function updateChoice(input) {
  const before = state.missing;
  glide(() => {
    render(input);
    if (!tapped) return false;
    const card = input.closest('.card');
    const current = card.id === `card-${answers.opened}`; // 지난 카드를 고칠 때는 새로 비게 된 칸으로만 가요
    const places = Object.keys(state.missing).filter((name) => name !== 'debts' && (current || !(name in before))).map(placeOf).filter((place) => card.contains(place));
    const place = places.find((one) => input.compareDocumentPosition(one) & Node.DOCUMENT_POSITION_FOLLOWING) ?? places[0];
    if (!place) return false;
    focusInPlace(place.querySelector('input'));
    return keepInView(place.closest('.q-sub, .q'));
  });
}

/* ── 다음 카드 ── */
// 다음을 같은 자리에서 두 번 누르면 둘째 누름은 버려요. 손가락 밑을 지나가는 새 카드의 답이 골라지지 않게
let pressed = { until: 0 };
for (const type of ['mousedown', 'click']) {
  addEventListener(type, (event) => {
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 24) pressed = { until: 0 }; // 다른 곳을 눌렀으면 두 번 누르기가 아니에요
    if (event.timeStamp > pressed.until) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}
function goNext({ clientX, clientY, detail, timeStamp }) {
  const [first] = Object.keys(state.missing);
  asked = Boolean(first);
  if (first) {
    update();
    return $(first === 'debts' ? '[data-add]' : `[name="${first}"], #${first}`).focus();
  }
  answers.opened++;
  pressed = { x: clientX, y: clientY, until: detail ? timeStamp + 500 : 0 }; // 키보드로 눌렀으면(detail 0) 버리지 않아요
  glide(() => {
    render(document.body);
    const card = $(`#card-${answers.opened}`);
    // 마지막 카드는 금리가 이미 들어 있어서, 휴대폰 자판이 결과를 가리지 않게 제목으로 가요
    focusInPlace(card.querySelector(answers.opened === 3 ? '.card-title' : 'input'));
    bringUp(card);
  });
}

/* ── 창 ── */
let returnTo; // 창을 닫으면 초점이 갈 곳을 찾는 함수
function openDialog(selector) {
  // 스크롤 막대가 사라진 만큼 비워서 뒤 화면이 옆으로 밀리지 않게 해요
  document.documentElement.style.paddingRight = `${innerWidth - document.documentElement.clientWidth}px`;
  $(selector).showModal();
}

/* ── 대출 넣기·고치기 시트 ── */
let draft; // { who, name, type, texts, index } index는 고치는 대출의 자리, 새로 넣을 때는 null
const draftFields = () => debtFields(draft.type);
const draftInputs = () => draftFields().map((field) => $('#debt-' + field));

function openDebt(who, index, opener) {
  draft = index === null ? { who, name: '신용대출', type: 'creditBullet', texts: {}, index } : { ...structuredClone(answers.debts[index]), index };
  returnTo = () => opener;
  $('#debt-title').textContent = `${WHO[who]} ${index === null ? '넣기' : '고치기'}`;
  $('#debt-submit').textContent = index === null ? '넣기' : '고치기';
  $('#debt-remove').hidden = index === null;
  for (const [field, { suffix }] of Object.entries(DEBT_FIELDS)) {
    const input = $('#debt-' + field);
    input.value = draft.texts[field] ?? '';
    if (suffix === '만 원') groupDigits(input);
  }
  setChoice('repay', draft.type === 'creditInstallment' ? draft.type : 'creditBullet');
  openDialog('#debt-sheet');
  fitSheet();
  $('#debt-sheet .sheet-body').scrollTop = 0;
  ($('[name="kind"]:checked') ?? $('[name="kind"]')).focus();
}
function showFields(name, type) {
  $('#repay').hidden = name !== '신용대출';
  for (const field of Object.keys(DEBT_FIELDS)) $('#debt-' + field).closest('.seed-field__root').hidden = !debtFields(type).includes(field);
  $('#kind-notice').hidden = !NOTICES[name];
  $('#kind-notice span').textContent = NOTICES[name] ?? '';
}
function showDraft() {
  setChoice('kind', draft.name);
  showFields(draft.name, draft.type);
  draftInputs().forEach((input, i, all) => { input.enterKeyHint = i === all.length - 1 ? 'done' : 'next'; });
  checkDraft();
}
// 칸 자리를 가장 큰 대출만큼 비워 둬요. 다른 칩을 골라도 창 높이가 같아서 칩이 제자리에 있어요
function fitSheet() {
  const values = $('#debt-values');
  const focused = document.activeElement; // 재는 동안 칸이 숨으면 초점을 잃어요
  values.style.minHeight = '';
  const heights = Object.entries(DEBT_NAMES).map(([name, [type]]) => {
    showFields(name, type);
    return values.getBoundingClientRect().height;
  });
  values.style.minHeight = `${Math.max(...heights)}px`;
  showDraft();
  focused.focus();
}
function chooseDraft(changes) {
  Object.assign(draft, changes); // 이름이 같은 칸의 값은 남아 있어요
  showDraft();
  if (tapped) focusBlank();
}
const focusBlank = () => draftInputs().find((input) => !input.value)?.focus();
// 틀린 값은 바로, 빈칸은 넣기를 누른 뒤에 알려요.
function checkDraft(submitted = false) {
  for (const field of draftFields()) {
    const { label, suffix, read } = DEBT_FIELDS[field];
    const { value, error, empty } = read($('#debt-' + field).value);
    describe('debt-' + field, error ?? (submitted && empty ? `${josa(label, '을', '를')} 넣어 주세요.` : ''), value !== undefined && suffix === '만 원' ? money(value) : '');
  }
}
function submitDebt(event) {
  event.preventDefault();
  checkDraft(true);
  if (!readDebt(draft)) return draftInputs().find((input) => input.matches('[aria-invalid]')).focus();
  const { who, name, type, index } = draft;
  const debt = { who, name, type, texts: Object.fromEntries(draftFields().map((field) => [field, draft.texts[field].replace(/[,\s]|\.$/g, '')])) };
  const place = index ?? answers.debts.length;
  answers.debts[place] = debt;
  returnTo = () => $(`[data-debt="${place}"]`);
  update();
  speak();
  $('#debt-sheet').close();
}
function removeDebt() {
  const { index } = draft;
  const [debt] = answers.debts.splice(index, 1);
  update();
  speak();
  showSnackbar(`${josa(debtName(debt), '을', '를')} 뺐어요`, () => $(`[data-add="${debt.who}"]`), () => {
    answers.debts.splice(index, 0, debt);
    update(document.body);
    speak();
    $(`[data-debt="${index}"]`).focus();
  });
  returnTo = () => $('#undo');
  $('#debt-sheet').close();
}

/* ── 뺀 뒤 되돌리기 안내 ── */
let snackbarTimer;
let snackbarHome; // 안내가 사라질 때 초점이 갈 곳을 찾는 함수
function showSnackbar(message, home, undo) {
  snackbarHome = home;
  $('#snackbar').innerHTML = `<div class="seed-snackbar__root" data-open><div class="seed-snackbar__content"><span class="seed-snackbar__message">${message}</span><button type="button" class="seed-snackbar__actionButton" id="undo">되돌리기</button></div></div>`;
  $('#undo').addEventListener('click', () => { hideSnackbar(); undo(); });
  waitSnackbar();
}
function hideSnackbar() {
  clearTimeout(snackbarTimer);
  const focused = $('#snackbar').contains(document.activeElement);
  $('#snackbar').innerHTML = '';
  if (focused) snackbarHome()?.focus({ preventScroll: true });
}
function waitSnackbar() {
  clearTimeout(snackbarTimer);
  snackbarTimer = setTimeout(() => {
    // 마우스를 올렸거나 키보드 초점이 있으면 사라지지 않고 기다려요.
    if ($('#snackbar').matches(':hover, :has(:focus-visible)')) waitSnackbar();
    else hideSnackbar();
  }, 6000);
}

/* ── 처음부터 다시 입력하기 ── */
function clearAll() {
  answers = blankAnswers();
  term = 30;
  openYear = null;
  asked = false;
  setChoice('term', term);
  setOpen('basis', false);
  setOpen('years', false);
  clearTimeout(speaking);
  $('#live').textContent = '';
  hideSnackbar();
  start();
  returnTo = () => $('[name="type"]');
  $('#clear-dialog').close();
  scrollTo(0, 0);
}
function start() {
  for (const field of Object.keys(QUESTIONS)) $('#' + field).value = answers[field];
  space = 0;
  render(document.body); // 움직임 없이
  placeMini();
}

/* ── 시작 ── */
// 초점을 옮기는 키는 움직임을 끝내고 받아요. 브라우저가 지나가는 자리를 보고 화면을 옮기지 않게
addEventListener('keydown', ({ key }) => { if (key === 'Tab' || key === 'Enter') settle(); }, true);
for (const [field, question] of Object.entries(QUESTIONS)) $(`[data-field="${field}"]`).innerHTML = fieldHtml(field, question);
$('#debt-fields').innerHTML = Object.entries(DEBT_FIELDS).map(([field, look]) => fieldHtml('debt-' + field, look)).join('');
const SEGMENT = 'seed-segmented-control__root';
const noYes = (name) => segment(name, 'no', '없어요') + segment(name, 'yes', '있어요');
// 타입이나 층을 고르면 공고의 분양가를 채워요. 새 타입에 없는 층이면 층을 다시 골라요.
function choosePrice(input, changes) {
  Object.assign(answers, changes);
  const price = listPrice(answers);
  if (!price) answers.floor = null;
  $('#price').value = price ?? '';
  groupDigits($('#price'));
  answers.price = $('#price').value;
  updateChoice(input);
  speak('price', price && `분양가 ${money(price * 10000)}을 채웠어요.`);
}
mountChoice('type', 'type-label', 'boxes', Object.keys(PRICES).sort().map((type) => box('type', type, type)).join(''), (type, input) => choosePrice(input, { type }));
mountChoice('floor', 'floor-label', 'boxes', '', (floor, input) => choosePrice(input, { floor }));
mountChoice('spouse', 'spouse-label', SEGMENT, noYes('spouse'), (value, input) => { answers.spouse = value; updateChoice(input); speak(); });
mountChoice('debt', 'debt-label', SEGMENT, noYes('debt'), (value, input) => {
  answers.debt = value;
  update(input);
  speak();
  if (value === 'yes' && !answers.debts.some(({ who }) => who === 'me' || answers.spouse === 'yes')) openDebt('me', null, input);
});
mountChoice('kind', 'kind-label', 'boxes chips', Object.keys(DEBT_NAMES).map((name) => box('kind', name, name)).join(''),
  (name) => chooseDraft({ name, type: name === '신용대출' ? $('[name="repay"]:checked').value : DEBT_NAMES[name][0] }));
mountChoice('repay', 'repay-label', SEGMENT, segment('repay', 'creditBullet', '만기에 한 번에') + segment('repay', 'creditInstallment', '매달 나눠서'), (type) => {
  setChoice('repay', type);
  chooseDraft({ type });
});
mountChoice('term', 'years', SEGMENT, segment('term', 30, '30년 만기') + segment('term', 40, '40년 만기'), (value) => {
  term = Number(value);
  openYear = null;
  setChoice('term', term);
  renderYears();
});
setChoice('term', term);

history.scrollRestoration = 'manual'; // 다시 들어올 때 시작할 자리는 아래에서 정해요
const saved = load();
if (saved) answers = saved;
start();
// 답하다 만 사람은 이어서 답할 카드에서 시작해요. 첫 카드면 맨 위 그대로예요. 자판이 올라오지 않게 초점은 주지 않아요
const resume = state.turn ? placeOf(state.turn).closest('.card') : $(`#card-${answers.opened}`);
if (saved && (state.turn || answers.opened < 3) && resume.id !== 'card-0') bringUp(resume);
if ($('#floor-error').textContent) speak('price');

// Enter(휴대폰 자판의 '다음')를 누르면 같은 카드의 다음 칸이나 다음 고르기로 가요.
function nextInput(input) {
  const inputs = [...input.closest('.card').querySelectorAll('input')].filter((one) => one.checkVisibility() && one.name !== 'term')
    .filter((one, _, all) => one.type === 'text' || one === (all.find((other) => other.name === one.name && other.checked) ?? all.find((other) => other.name === one.name)));
  return inputs[inputs.indexOf(input) + 1];
}
for (const [field, { suffix }] of Object.entries(QUESTIONS)) {
  const input = $('#' + field);
  input.addEventListener('input', () => {
    if (suffix === '만 원') groupDigits(input);
    answers[field] = input.value;
    update();
    speak(field);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    if (field === 'rate' && state.max) { // 막 나온 결과가 화면 위로 지나가지 않게 결과 제목으로 가요
      $('#max-title').focus({ preventScroll: true });
      bringUp($('#max-title'));
      return;
    }
    const next = nextInput(input);
    const button = input.closest('.card').querySelector('[data-next]:not([hidden])');
    if (next) next.focus();
    else if (button) button.click(); // 마지막 칸이면 다음 카드로
    else input.blur();
  });
}
// 금리를 비운 채로 벗어나면 처음 값으로 돌아가요. 결과가 다시 나타나도 새로 누른 칸은 제자리에 있어요.
$('#rate').addEventListener('blur', ({ relatedTarget }) => {
  if ($('#rate').value.trim()) return;
  answers.rate = $('#rate').value = RATE;
  update(relatedTarget ?? document.body);
  speak('rate');
});
// 전액받기: 네 금액 중 가장 큰 금액을 손으로 넣은 것처럼 채워요. 초점은 버튼에 둬서 휴대폰 자판이 올라오지 않아요
$('#loan-max').addEventListener('click', ({ currentTarget }) => {
  const { max } = state.max.top;
  answers.loan = $('#loan').value = (max / 10000).toLocaleString('ko-KR');
  focusInPlace(currentTarget); // 사파리는 버튼을 눌러도 초점을 주지 않아요
  update(currentTarget);
  speak('loan', `${money(max)}을 채웠어요.`);
});
for (const next of document.querySelectorAll('[data-next]')) next.addEventListener('click', goNext);
$('#debt-question').addEventListener('click', (event) => {
  const target = event.target.closest('button');
  if (target?.dataset.add) openDebt(target.dataset.add, null, target);
  else if (target) openDebt(answers.debts[target.dataset.debt].who, Number(target.dataset.debt), target);
});
$('#debt-fields').addEventListener('input', ({ target }) => {
  const field = target.id.slice('debt-'.length);
  if (DEBT_FIELDS[field].suffix === '만 원') groupDigits(target);
  draft.texts[field] = target.value;
  checkDraft();
});
$('#debt-values').parentElement.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  if (event.target.type === 'radio') { // 고르기에서 Enter를 눌러 빈칸 그대로 넣지 않게
    event.preventDefault();
    return focusBlank();
  }
  const inputs = draftInputs();
  const next = inputs[inputs.indexOf(event.target) + 1];
  if (!next) return; // 마지막 칸이면 넣기
  event.preventDefault();
  next.focus();
});
$('#debt-sheet form').addEventListener('submit', submitDebt);
$('#debt-remove').addEventListener('click', removeDebt);

$('#clear').addEventListener('click', () => {
  $('#clear-desc').textContent = `넣은 답${answers.debts.length ? `과 대출 ${answers.debts.length}건` : ''}이 이 브라우저에서 모두 지워져요.`;
  returnTo = () => $('#clear');
  openDialog('#clear-dialog');
});
$('#clear-confirm').addEventListener('click', clearAll);
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (event) => { if (event.target.closest('[data-close]')) dialog.close(); });
  dialog.addEventListener('close', () => {
    document.documentElement.style.paddingRight = '';
    returnTo()?.focus();
  });
  // 뒤 화면은 브라우저가 막아 줘요. Tab이 주소창으로 나가지 않고 창 안에서만 돌게 해요.
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const stops = [...dialog.querySelectorAll('button, input')].filter((one) => one.tabIndex >= 0 && one.checkVisibility());
    const edge = event.shiftKey ? stops[0] : stops.at(-1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? stops.at(-1) : stops[0]).focus();
  });
}
$('#basis').addEventListener('click', () => { setOpen('basis', !isOpen('basis')); placeMini(); });
$('#years').addEventListener('click', () => { setOpen('years', !isOpen('years')); renderYears(); });
$('#rows').addEventListener('click', (event) => { const year = event.target.closest('.yr'); if (year) toggleYear(year); });

// SEED React가 하는 입력칸 초점 표시를 대신해요
for (const type of ['focusin', 'focusout']) document.addEventListener(type, ({ target }) => target.closest('.seed-text-input__root')?.toggleAttribute('data-focus', type === 'focusin'));

addEventListener('scroll', placeMini, { passive: true });
let width = innerWidth;
addEventListener('resize', () => {
  if (innerWidth !== width && $('#debt-sheet').open) fitSheet();
  if (innerWidth !== width) space = 0; // 폭이 바뀌면 빈자리를 줄 높이에 새로 맞춰요. 자판이 열려 높이만 바뀔 때는 그대로 둬요
  width = innerWidth;
  fitSpace();
  placeMini();
  if (state.loan) renderYears();
});
