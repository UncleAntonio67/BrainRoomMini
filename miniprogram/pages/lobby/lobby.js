const { callCloud } = require('../../utils/cloud');
const { getState, subscribe } = require('../../store/globalStore');
const { request } = require('../../utils/request');

const DEFAULT_AVATAR = 'https://mmbiz.qpic.cn/mmbiz_png/OdL2fEicm6xjPZK8m9xCQzN7m5zQkz9nCiaD7W8jP4d8icvQfN2LhR9ic8QYY6x7wM5xVJtic6yxq0QiafM2H3Fh9I9Q/0';

Page({
  data: {
    score: 0,
    coins: 5600,
    roomNo: '',
    joiningRoom: false,
    user: {},
    nickName: '竞技玩家',
    avatarUrl: DEFAULT_AVATAR,
    compact: false,
    showModeSelect: false,
    selectedGameCode: '',
    selectedGameTitle: '',
    featuredGames: [
      {
        code: 'billiards',
        title: '8球撞球',
        desc: '伪3D质感 · 上帝视角 · 竞技手感',
        tag: '推荐',
        online: '5k+',
        bgClass: 'card-pool'
      },
      {
        code: 'darts',
        title: '飞镖竞技',
        desc: '精准操控 · 酒吧氛围',
        tag: 'ARCADE',
        online: '2k+',
        bgClass: 'card-darts'
      },
      {
        code: 'xiangqi',
        title: '中国象棋',
        desc: '楚河汉界 · 运筹帷幄',
        tag: 'CLASSIC',
        online: '3k+',
        bgClass: 'card-xiangqi'
      },
      {
        code: 'gomoku',
        title: '五子棋',
        desc: '智慧博弈 · 落子无悔',
        tag: 'STRATEGY',
        online: '4k+',
        bgClass: 'card-gomoku'
      }
    ]
  },

  onLoad() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const compact = (info.windowHeight || 390) <= 420;
    this.setData({ compact });

    this.unsubscribe = subscribe((state) => {
      this.setData({ score: state.score || 0 });
    });
  },

  onShow() {
    const state = getState();
    if (!state.user || !state.user.openid) {
      wx.redirectTo({ url: '/pages/login/login' });
      return;
    }

    const user = state.user || {};
    this.setData({
      score: state.score || 0,
      user,
      nickName: user.nickName || '竞技玩家',
      avatarUrl: user.avatarUrl || DEFAULT_AVATAR
    });

    request({ url: '/health', method: 'GET' }).catch(() => {});
  },

  onUnload() {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  },

  onTapRank() {
    wx.navigateTo({ url: '/pages/rank/rank' });
  },

  onTapMenu() {
    wx.showToast({ title: '功能开发中', icon: 'none' });
  },

  onRoomInput(event) {
    this.setData({ roomNo: (event.detail.value || '').replace(/\D/g, '') });
  },

  onSelectGame(event) {
    const gameType = event.currentTarget.dataset.game;
    const item = this.data.featuredGames.find((game) => game.code === gameType);
    if (!item) {
      return;
    }
    this.setData({
      showModeSelect: true,
      selectedGameCode: item.code,
      selectedGameTitle: item.title,
      roomNo: ''
    });
  },

  closeModeSelect() {
    this.setData({
      showModeSelect: false,
      selectedGameCode: '',
      selectedGameTitle: '',
      roomNo: ''
    });
  },

  async onSelectPve() {
    const gameType = this.data.selectedGameCode;
    this.closeModeSelect();

    if (gameType === 'gomoku') {
      wx.navigateTo({ url: '/pages/games/gomoku/gomoku?mode=ai' });
      return;
    }

    if (gameType === 'billiards') {
      wx.navigateTo({ url: '/pages/games/billiards/billiards?mode=ai' });
      return;
    }

    wx.showToast({ title: '该游戏开发中', icon: 'none' });
  },

  async onSelectPvp() {
    const gameType = this.data.selectedGameCode;
    if (gameType !== 'gomoku' && gameType !== 'billiards') {
      wx.showToast({ title: '该游戏开发中', icon: 'none' });
      return;
    }

    try {
      const res = await callCloud('createRoom', { gameType });
      this.closeModeSelect();
      wx.navigateTo({ url: `/pages/room/room?roomId=${res.roomId}` });
    } catch (error) {
      wx.showToast({ title: error.message || '创建失败', icon: 'none' });
    }
  },

  async onJoinByCode() {
    if (this.data.joiningRoom) {
      return;
    }

    if (!/^\d{6}$/.test(this.data.roomNo)) {
      wx.showToast({ title: '请输入6位房间号', icon: 'none' });
      return;
    }

    this.setData({ joiningRoom: true });
    try {
      const res = await callCloud('joinRoom', { roomNo: this.data.roomNo });
      this.closeModeSelect();
      wx.navigateTo({ url: `/pages/room/room?roomId=${res.roomId}` });
    } catch (error) {
      wx.showToast({ title: error.message || '加入失败', icon: 'none' });
    } finally {
      this.setData({ joiningRoom: false });
    }
  }
});
