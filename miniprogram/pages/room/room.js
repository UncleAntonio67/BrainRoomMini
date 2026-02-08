const { callCloud } = require('../../utils/cloud');
const { getGamePage } = require('../../utils/game');
const wsClient = require('../../utils/wsClient');

const db = wx.cloud.database();

function toStatusText(status) {
  const map = {
    waiting: '等待中',
    playing: '进行中',
    finished: '已结束'
  };
  return map[status] || status;
}

Page({
  data: {
    roomId: '',
    room: {},
    user: {},
    myReady: false,
    canStart: false,
    isOwner: false,
    compact: false
  },

  async onLoad(options) {
    const roomId = options.roomId || '';
    const roomNo = options.roomNo || '';
    const user = getApp().globalData.user;

    if (!user || !user.openid) {
      wx.redirectTo({ url: '/pages/login/login' });
      return;
    }

    this.setData({ user });

    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ compact: (info.windowHeight || 390) <= 430 });

    if (roomId) {
      this.setData({ roomId });
      this.watchRoom();
      this.initWs();
      return;
    }

    if (roomNo) {
      const res = await callCloud('joinRoom', { roomNo });
      this.setData({ roomId: res.roomId });
      this.watchRoom();
      this.initWs();
    }
  },

  onUnload() {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    wsClient.close();
    if (this.unsubWs) {
      this.unsubWs();
      this.unsubWs = null;
    }
  },

  onShareAppMessage() {
    const room = this.data.room || {};
    return {
      title: `来玩 ${room.gameName}，房间号 ${room.roomNo}`,
      path: `/pages/room/room?roomNo=${room.roomNo}`
    };
  },

  initWs() {
    const wsUrl = getApp().globalData.wsUrl;
    if (!wsUrl) {
      return;
    }

    wsClient.connect(wsUrl);
    this.unsubWs = wsClient.onMessage((payload) => {
      if (payload && payload.type === 'room_update' && payload.roomId === this.data.roomId) {
        this.applyRoomData(payload.room);
      }
    });
  },

  watchRoom() {
    this.watcher = db.collection('brm_rooms').doc(this.data.roomId).watch({
      onChange: (snapshot) => {
        const room = snapshot.docs && snapshot.docs[0];
        if (!room) {
          return;
        }
        this.applyRoomData(room);
      },
      onError: () => {}
    });
  },

  applyRoomData(room) {
    const players = (room.players || []).map((player) => ({
      ...player,
      scoreText: `${player.score || 0}`
    }));
    const my = players.find((player) => player.openid === this.data.user.openid);
    const isOwner = room.createBy === this.data.user.openid;
    const readyCount = players.filter((player) => player.ready).length;

    this.setData({
      room: {
        ...room,
        players,
        statusText: toStatusText(room.status)
      },
      myReady: Boolean(my && my.ready),
      isOwner,
      canStart: isOwner && players.length === 2 && readyCount === 2 && room.status === 'waiting'
    });
  },

  async onToggleReady() {
    try {
      await callCloud('updateRoomState', {
        roomId: this.data.roomId,
        action: this.data.myReady ? 'cancelReady' : 'ready'
      });
    } catch (error) {
      wx.showToast({ title: error.message || '操作失败', icon: 'none' });
    }
  },

  async onStartGame() {
    try {
      await callCloud('updateRoomState', {
        roomId: this.data.roomId,
        action: 'startGame'
      });
    } catch (error) {
      wx.showToast({ title: error.message || '开局失败', icon: 'none' });
    }
  },

  onGoGame() {
    const page = getGamePage(this.data.room.gameType);
    if (!page) {
      return;
    }
    wx.navigateTo({ url: `${page}?roomId=${this.data.roomId}` });
  }
});
