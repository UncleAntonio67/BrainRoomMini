const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

async function ensureCollection(name) {
  try {
    await db.collection(name).limit(1).get();
  } catch (error) {
    const message = `${error && (error.message || error.errMsg || '')}`;
    if (message.includes('not exist') || message.includes('DATABASE_COLLECTION_NOT_EXIST')) {
      await db.createCollection(name);
      return;
    }
    throw error;
  }
}

const GAME_INIT_STATE = {
  gomoku: {
    board: Array.from({ length: 15 }, () => Array.from({ length: 15 }, () => '')),
    currentTurn: 'B',
    winner: ''
  },
  billiards: {
    balls: [],
    scores: [],
    turnOpenid: '',
    targetScore: 8,
    winnerOpenid: '',
    logs: []
  }
};

const GAME_NAMES = {
  gomoku: '五子棋',
  billiards: '策略台球'
};

function randomRoomNo() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function ensureUser(openid) {
  const userRes = await db.collection('brm_users').where({ openid }).limit(1).get();
  return userRes.data[0] || null;
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const gameType = event.gameType;

  if (!openid) {
    return { success: false, message: '未登录' };
  }
  if (!GAME_INIT_STATE[gameType]) {
    return { success: false, message: '不支持的游戏类型' };
  }

  await ensureCollection('brm_users');
  await ensureCollection('brm_rooms');

  const user = await ensureUser(openid);
  if (!user) {
    return { success: false, message: '用户不存在，请先登录' };
  }

  let roomNo = randomRoomNo();
  for (let i = 0; i < 8; i += 1) {
    const existing = await db.collection('brm_rooms').where({ roomNo, status: 'waiting' }).limit(1).get();
    if (!existing.data.length) {
      break;
    }
    roomNo = randomRoomNo();
  }

  const now = Date.now();

  const roomData = {
    roomNo,
    gameType,
    gameName: GAME_NAMES[gameType],
    status: 'waiting',
    players: [
      {
        openid,
        nickName: user.nickName,
        avatarUrl: user.avatarUrl,
        ready: false,
        score: 0,
        joinedAt: now
      }
    ],
    gameState: GAME_INIT_STATE[gameType],
    createBy: openid,
    createTime: now,
    updateTime: now,
    lastAction: 'created'
  };

  const created = await db.collection('brm_rooms').add({ data: roomData });

  return {
    success: true,
    roomId: created._id,
    roomNo
  };
};
