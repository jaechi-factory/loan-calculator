// 저장하는 곳에 묻는 함수예요. 주소가 비어 있으면 아무 데도 보내지 않고 '연결 안 됨'으로 답해요.
// 주소는 여기 한 곳에만 있어요. https://script.google.com/macros/s/…/exec 모양이에요.
const ADDRESS = '';
const WAIT = 20000; // 이만큼 기다려도 답이 없으면 끝내요(ms)

export default async (request) => {
  if (!ADDRESS) return { status: 'unavailable' };
  // 머리글을 더하지 않고 글자로 보내요. 그래야 브라우저가 사전 확인 요청을 보내지 않는데, 저장하는 곳은 그 요청에 답하지 못해요.
  // 답은 script.googleusercontent.com으로 넘겨져 와요. 그래서 index.html의 CSP에 두 주소가 있어요.
  const response = await fetch(ADDRESS, { method: 'POST', body: JSON.stringify(request), signal: AbortSignal.timeout(WAIT) });
  return response.json();
};
