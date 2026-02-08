const GAME_TYPES = [
  {
    code: 'gomoku',
    name: '五子棋',
    desc: '15x15 回合制竞技',
    page: '/pages/games/gomoku/gomoku',
    accent: '#00ff88'
  },
  {
    code: 'billiards',
    name: '策略桌球',
    desc: '向量碰撞 + 实时同步',
    page: '/pages/games/billiards/billiards',
    accent: '#ffd700'
  }
];

const ROOM_STATUS = {
  WAITING: 'waiting',
  PLAYING: 'playing',
  FINISHED: 'finished'
};

module.exports = {
  GAME_TYPES,
  ROOM_STATUS
};
