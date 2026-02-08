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

async function getUserByOpenid(openid) {
  const res = await db.collection('brm_users').where({ openid }).limit(1).get();
  return res.data[0] || null;
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { roomId, winnerOpenid = '', gameSummary = {} } = event;

  if (!openid) {
    return { success: false, message: '未登录' };
  }

  if (!roomId) {
    return { success: false, message: '缺少 roomId' };
  }

  await ensureCollection('brm_users');
  await ensureCollection('brm_rooms');
  await ensureCollection('brm_score_records');

  const roomRes = await db.collection('brm_rooms').doc(roomId).get();
  const room = roomRes.data;
  if (!room) {
    return { success: false, message: '房间不存在' };
  }

  const players = room.players || [];
  const inRoom = players.some((p) => p.openid === openid);
  if (!inRoom) {
    return { success: false, message: '无权限' };
  }

  if (room.status !== 'playing') {
    return { success: false, message: '房间不在进行中' };
  }

  if (!Array.isArray(players) || players.length !== 2) {
    return { success: false, message: '房间玩家数量异常' };
  }

  if (winnerOpenid && !players.some((p) => p.openid === winnerOpenid)) {
    return { success: false, message: '胜者不在当前房间' };
  }

  if (room.finishedBy) {
    return { success: true, message: '已结算' };
  }

  const now = Date.now();
  const scoreColl = db.collection('brm_score_records');
  const bonusWin = 10;
  const bonusLose = 2;
  const bonusDraw = 5;

  for (const player of players) {
    const isWinner = winnerOpenid && player.openid === winnerOpenid;
    const isDraw = !winnerOpenid;
    const delta = isDraw ? bonusDraw : isWinner ? bonusWin : bonusLose;

    await scoreColl.add({
      data: {
        roomId: room._id,
        roomNo: room.roomNo,
        openid: player.openid,
        nickName: player.nickName,
        gameType: room.gameType,
        gameName: room.gameName,
        isWinner,
        isDraw,
        delta,
        gameSummary,
        createTime: now
      }
    });

    const user = await getUserByOpenid(player.openid);
    if (!user) {
      continue;
    }

    await db.collection('brm_users').doc(user._id).update({
      data: {
        gamesPlayed: (user.gamesPlayed || 0) + 1,
        gamesWon: (user.gamesWon || 0) + (isWinner ? 1 : 0),
        totalScore: (user.totalScore || 0) + delta,
        updateTime: now
      }
    });
  }

  await db.collection('brm_rooms').doc(room._id).update({
    data: {
      status: 'finished',
      finishedBy: openid,
      winnerOpenid,
      updateTime: now,
      lastAction: 'finished'
    }
  });

  return {
    success: true
  };
};
