/* 방·참여자·대화 — 세 시안이 같은 내용을 쓰도록 한 곳에 모음 */
window.ROOM = {
  name: '새새븡',
  topic: '2.5D 오피스 UI 시안 비교',
  people: [
    { id: 'host',     name: '방장',   role: '나',            av: 'assets/host.svg' },
    { id: 'banjjak',  name: '반짝이', role: '오케스트레이터', av: 'assets/banjjak.svg' },
    { id: 'chukchuk', name: '척척이', role: '코드·테스트',   av: 'assets/chukchuk.svg' },
    { id: 'que',      name: '큐',     role: '리서치',        av: 'assets/muse.svg' },
    { id: 'itring',   name: '있링',   role: '문서·정리',     av: 'assets/pickle.svg' }
  ],
  speaker: 'banjjak',
  bubble: '셋 다 캡처해서 올릴게!',
  messages: [
    { id: 'host', time: '21:04', me: true,
      html: '오늘은 2.5D 오피스 UI 시안 3개 비교하자. 각자 맡은 안 캡처까지 붙여줘.' },
    { id: 'banjjak', time: '21:05',
      html: '<mark class="mention">@척척이</mark> A안 접기 상태, 새로고침해도 유지되는지 확인해줄래?' },
    { id: 'chukchuk', time: '21:06',
      html: '확인 완료. localStorage에 저장했고, 접힌 채로 열려도 190px로 복원돼 👌' },
    { id: 'que', time: '21:07',
      html: 'B안 타일은 390 폭에서 2×2로 딱 떨어져. 발화자 테두리 0.4s로 잡았어' },
    { id: 'itring', time: '21:08',
      html: 'C안 바텀시트 42%면 마지막 두 줄이 스크롤 없이 보여. 나는 이게 제일 편해' }
  ]
};
