const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const roomNo = String(event.roomNo || '');

  if (!openid) {
    return { success: false, message: '未登录' };
  }

  if (!/^\d{6}$/.test(roomNo)) {
    return { success: false, message: '房间号格式错误' };
  }

  const roomRes = await db.collection('brm_rooms').where({ roomNo, status: 'waiting' }).limit(1).get();
  if (!roomRes.data.length) {
    return { success: false, message: '房间不存在或不可加入' };
  }

  const room = roomRes.data[0];

  const players = room.players || [];
  const existed = players.find((p) => p.openid === openid);
  if (existed) {
    return { success: true, roomId: room._id };
  }

  if (players.length >= 2) {
    return { success: false, message: '房间已满' };
  }

  const userRes = await db.collection('brm_users').where({ openid }).limit(1).get();
  if (!userRes.data.length) {
    return { success: false, message: '用户不存在，请先登录' };
  }

  const user = userRes.data[0];
  const now = Date.now();
  const nextPlayers = players.concat({
    openid,
    nickName: user.nickName,
    avatarUrl: user.avatarUrl,
    ready: false,
    score: 0,
    joinedAt: now
  });

  const nextState = {
    ...(room.gameState || {})
  };

  if (room.gameType === 'billiards') {
    nextState.scores = nextPlayers.map((p) => ({
      openid: p.openid,
      nickName: p.nickName,
      score: 0
    }));
    nextState.targetScore = nextState.targetScore || 15;
    nextState.logs = nextState.logs || [];
    if (!nextState.turnOpenid) {
      nextState.turnOpenid = nextPlayers[0].openid;
    }
  }

  await db.collection('brm_rooms').doc(room._id).update({
    data: {
      players: nextPlayers,
      gameState: nextState,
      updateTime: now,
      lastAction: 'joined'
    }
  });

  return {
    success: true,
    roomId: room._id
  };
};
