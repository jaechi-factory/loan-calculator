// 넣은 값을 한 덩어리로 묶고 되돌리는 부분과, 화면이 저장하는 곳을 부르는 약속. 여기서 밖으로 보내는 코드는 없어요.
import { DEBT_RULES, DEFAULTS, calculate, calculateLimit } from './calc.js';

export const INITIAL = { ...DEFAULTS, ownIncome: null, spouseIncome: null, basis: 'individual', sector: 'bank' };
const TEXT_FIELDS = Object.keys(INITIAL).filter((key) => key !== 'basis' && key !== 'sector'); // 글자로 넣는 칸
const pick = (from, keys) => Object.fromEntries(keys.map((key) => [key, from[key]]));

// { values, texts, changes, debts } ↔ 글자 하나. 브라우저 기억과 이름·숫자 저장이 같은 모양을 써요.
// savedAt(저장한 때)은 이름·숫자 저장에만 있어요.
export const pack = ({ values, texts, changes, debts, savedAt }) => JSON.stringify({ values, texts, changes, debts, savedAt });

// 계산에 쓰기 전에 다시 확인해요. 깨졌거나 하나라도 범위 밖이면 null이에요.
export function unpack(text) {
  try {
    const saved = JSON.parse(text);
    const values = pick(saved.values, Object.keys(INITIAL));
    const texts = pick(saved.texts, TEXT_FIELDS);
    const changes = saved.changes.map(({ month, type, value, memo }) => ({ month, type, value, memo: String(memo ?? '') }));
    const debts = saved.debts.map((debt) => pick(debt, ['type', ...Object.keys(DEBT_RULES[debt.type])]));
    // 만기 밖으로 나간 변경은 화면이 알려 주므로 남겨 둬요.
    const wrong = [...calculate({ ...values, months: 480 }, changes).errors, ...calculateLimit(values, values, debts).errors];
    if (wrong.length || Object.values(texts).some((value) => typeof value !== 'string')) return null;
    if (values.months !== null && values.graceMonths >= values.months) return null;
    return { values, texts, changes, debts };
  } catch {
    return null;
  }
}

/* ── 이름과 숫자 4자리로 저장하기 ── */
// 휴대폰 자판이 첫 글자를 대문자로 바꾸거나 빈칸이 들어가도 같은 이름으로 봐요.
const normalizeName = (name) => name.normalize('NFKC').replace(/\s/g, '').toLowerCase();
export const validId = (name, pin) => normalizeName(name) !== '' && /^\d{4}$/.test(pin);

const STATUSES = ['ok', 'mismatch', 'exists', 'blocked', 'unavailable'];

/**
 * send는 저장하는 곳에 한 번 묻는 함수예요. 저장하는 곳이 정해지면 이 함수만 새로 써요.
 *   send({ action: 'create' | 'overwrite' | 'load' | 'remove', name, pin, data, since }) → { status, data?, retryAt? }
 *   data는 pack()이 만든 글자이고, create와 overwrite일 때만 보내요.
 *   since는 overwrite에만 있을 수 있어요. 저장값의 savedAt이 이것과 다르면 덮어쓰지 않고 exists로 답해요.
 * 돌려주는 것은 모두 { status }예요.
 *   ok 됨 / mismatch 이름이나 숫자가 맞지 않음(저장값이 없을 때도 같아요) / exists 처음 저장인데 이미 저장값이 있거나, since 뒤에 다른 기기에서 저장함
 *   blocked 여러 번 틀려 잠깐 막힘. retryAt은 다시 할 수 있는 때(ms) / unavailable 연결 안 됨
 * save가 ok면 savedAt(저장한 때, ms)이 있어요.
 * load가 ok면 data에 { values, texts, changes, debts }와 savedAt이 있어요. 저장값이 깨졌으면 data가 null이에요.
 */
export function connect(send) {
  const call = async (action, name, pin, data, since) => {
    if (!validId(name, pin)) return { status: 'mismatch' };
    try {
      const answer = await send({ action, name: normalizeName(name), pin, ...(data !== undefined && { data }), ...(since !== undefined && { since }) });
      if (!STATUSES.includes(answer.status)) return { status: 'unavailable' };
      if (answer.status === 'blocked') return { status: 'blocked', retryAt: answer.retryAt };
      if (action !== 'load' || answer.status !== 'ok') return { status: answer.status };
      const state = unpack(answer.data);
      return { status: 'ok', data: state, savedAt: state && JSON.parse(answer.data).savedAt };
    } catch {
      return { status: 'unavailable' };
    }
  };
  return {
    save: async (name, pin, state, { overwrite = false, since } = {}) => {
      const savedAt = Date.now();
      const answer = await call(overwrite ? 'overwrite' : 'create', name, pin, pack({ ...state, savedAt }), since);
      return answer.status === 'ok' ? { ...answer, savedAt } : answer;
    },
    load: (name, pin) => call('load', name, pin),
    remove: (name, pin) => call('remove', name, pin),
  };
}
