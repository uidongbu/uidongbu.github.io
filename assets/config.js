/*
 * 설정 파일
 * 시트 주소나 담당자 이름, 머리 사진이 바뀌면 이 파일만 고치면 됩니다.
 */
window.UID_CONFIG = {
  title: '우이동부 봉사 계획표',

  /* 전시대 변경 연락을 받는 형제 */
  cartContact: '정승수',

  /* 화면을 다시 열었을 때 이 시간(분)이 지났으면 시트를 새로 읽습니다 */
  refreshMinutes: 5,

  /* 구글 시트 (링크가 있는 사람은 누구나 보기 상태여야 읽힙니다) */
  sheets: {
    general: { id: '1Lm7YGSFnxC2XMvAjcE0K-g5TC1J-yR_GPWWJ6LwhyJs', weekTab: '주간', excTab: '예외' },
    cart: { id: '1h1z4WEVCZ-98zU3HC-PcFL_cmE48bIoKi1M0ZuDPNYo', inputGid: '54576402' },
    group: {
      id: '1AqpxE7lq0JajrzfJsemjJSCfYDsY0O4gwIVa-l4Aqmc',
      mainGid: '562674233', mainRange: 'A2:B8',
      cardsGid: '965081528', cardsRange: 'A1:F20'
    },
    /* 회중 명단: A열 이름, B열 전시대(승인된 분은 O). 설정의 '내 이름' 목록과 전시대 탭의 이름 목록이 여기서 나옵니다 */
    roster: { id: '1k2AXwc-aVwY6uuHnDPsrPFNTN6sB7aY0E8PhR0wQceE' },
    /* 주말 인도자: A열 날짜, C열 인도자. 토요일과 일요일은 이 시트에 적힌 이름이 주간 표보다 우선합니다 */
    weekend: { id: '10oS4AdKGHhe41qeWcMcCirbzSCdEfJPx-Y4Y7Y9eg2g' }
  },

  /*
   * 탭별 머리 사진: 구글 드라이브 사진 폴더의 파일을 그대로 불러옵니다.
   * 사진을 바꾸려면 드라이브에 새 사진을 올리고 아래 주소의 파일 ID만 바꾸면 됩니다.
   * pos 는 사진에서 보여 줄 위치입니다 (가로 세로).
   */
  hero: {
    home: { img: 'https://lh3.googleusercontent.com/d/1EwZveqoT79IXzLIhpJ7dSb0Hha-kb8oY=w1000', pos: 'center 18%' },
    cart: { img: 'https://lh3.googleusercontent.com/d/1oLvo4kNFzxXuf2z2l0_eK6ZG65vMLSxR=w1000', pos: 'center 12%' },
    group: { img: 'https://lh3.googleusercontent.com/d/1JTsoyg0w4CM0norzBehm3RcOEBBOiZQd=w1000', pos: 'center 16%' }
  }
};
