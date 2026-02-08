const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

function toStatusText(status) {
  const map = {
    waiting: '等待中',
    playing: '进行中',
    finished: '已结束'
  };
  return map[status] || status;
}

exports.main = async () => {
  const roomsRes = await db
    .collection('brm_rooms')
    .where({ status: 'waiting' })
    .orderBy('createTime', 'desc')
    .limit(30)
    .get();

  const rooms = (roomsRes.data || []).map((room) => ({
    _id: room._id,
    roomNo: room.roomNo,
    gameType: room.gameType,
    gameName: room.gameName,
    status: room.status,
    statusText: toStatusText(room.status),
    playerCount: (room.players || []).length
  }));

  const topRes = await db
    .collection('brm_users')
    .orderBy('totalScore', 'desc')
    .limit(10)
    .get();

  const topUsers = (topRes.data || []).map((u) => ({
    openid: u.openid,
    nickName: u.nickName,
    avatarUrl: u.avatarUrl,
    gamesWon: u.gamesWon || 0,
    totalScore: u.totalScore || 0
  }));

  return {
    success: true,
    rooms,
    topUsers
  };
};
