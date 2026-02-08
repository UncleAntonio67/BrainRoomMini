const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

function resetGameState(gameType, players) {
  if (gameType === 'gomoku') {
    return {
      board: Array.from({ length: 15 }, () => Array.from({ length: 15 }, () => '')),
      currentTurn: 'B',
      winner: ''
    };
  }

  if (gameType === 'billiards') {
    return {
      balls: [],
      scores: (players || []).map((p) => ({
        openid: p.openid,
        nickName: p.nickName,
        score: 0
      })),
      turnOpenid: players && players[0] ? players[0].openid : '',
      targetScore: 8,
      winnerOpenid: '',
      logs: []
    };
  }

  return {};
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { roomId, action, payload = {} } = event;

  if (!openid) {
    return { success: false, message: '未登录' };
  }

  if (!roomId) {
    return { success: false, message: '缺少 roomId' };
  }

  const roomRes = await db.collection('brm_rooms').doc(roomId).get();
  const room = roomRes.data;
  if (!room) {
    return { success: false, message: '房间不存在' };
  }

  const players = room.players || [];
  const playerIndex = players.findIndex((p) => p.openid === openid);
  if (playerIndex < 0) {
    return { success: false, message: '不在房间内' };
  }

  const now = Date.now();
  const updateData = {
    updateTime: now,
    lastAction: action
  };

  if (action === 'ready' || action === 'cancelReady') {
    if (room.status !== 'waiting') {
      return { success: false, message: '非等待状态不可准备' };
    }
    const nextPlayers = players.map((p) => ({ ...p }));
    nextPlayers[playerIndex].ready = action === 'ready';
    updateData.players = nextPlayers;
  } else if (action === 'startGame') {
    if (room.status !== 'waiting') {
      return { success: false, message: '房间状态不允许开始' };
    }

    if (room.createBy !== openid) {
      return { success: false, message: '仅房主可开始' };
    }

    if (players.length !== 2) {
      return { success: false, message: '需两名玩家' };
    }

    const allReady = players.every((p) => p.ready);
    if (!allReady) {
      return { success: false, message: '双方需先准备' };
    }

    updateData.status = 'playing';
    updateData.finishedBy = null;
    updateData.gameState = resetGameState(room.gameType, players);
  } else if (action === 'gameMove') {
    if (room.status !== 'playing') {
      return { success: false, message: '房间未在对局中' };
    }

    updateData.gameState = {
      ...(room.gameState || {}),
      ...payload
    };
  } else {
    return { success: false, message: '未知操作' };
  }

  await db.collection('brm_rooms').doc(roomId).update({ data: updateData });

  return {
    success: true
  };
};
