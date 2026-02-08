const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { roomId } = event;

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
  const nextPlayers = players.filter((p) => p.openid !== openid);
  if (nextPlayers.length === players.length) {
    return { success: false, message: '用户不在房间内' };
  }

  if (!nextPlayers.length) {
    await db.collection('brm_rooms').doc(roomId).remove();
    return { success: true, removed: true };
  }

  const now = Date.now();
  const updateData = {
    players: nextPlayers,
    updateTime: now,
    lastAction: 'left'
  };

  if (room.status === 'playing') {
    updateData.status = 'finished';
    updateData.finishedBy = openid;
    updateData.winnerOpenid = nextPlayers[0].openid;
  }

  if (room.gameType === 'billiards') {
    const state = room.gameState || {};
    updateData.gameState = {
      ...state,
      scores: (state.scores || []).filter((s) => s.openid !== openid),
      turnOpenid: nextPlayers[0] ? nextPlayers[0].openid : ''
    };
  }

  await db.collection('brm_rooms').doc(roomId).update({ data: updateData });

  return {
    success: true,
    removed: false
  };
};
