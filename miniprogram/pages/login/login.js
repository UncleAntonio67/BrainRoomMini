const { callCloud } = require('../../utils/cloud');
const { setState } = require('../../store/globalStore');

Page({
  data: {
    loading: false,
    compact: false
  },

  onLoad() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ compact: (info.windowHeight || 390) <= 430 });
  },

  onShow() {
    const app = getApp();
    if (app.globalData.user && app.globalData.user.openid) {
      wx.redirectTo({ url: '/pages/lobby/lobby' });
    }
  },

  async onWechatLogin() {
    if (this.data.loading) {
      return;
    }

    this.setData({ loading: true });

    try {
      let userInfo = {};
      try {
        const profileRes = await wx.getUserProfile({ desc: '用于展示竞技昵称与头像' });
        userInfo = profileRes.userInfo || {};
      } catch (error) {
        userInfo = {};
      }

      const result = await callCloud('login', {
        userProfile: {
          nickName: userInfo.nickName || '竞技玩家',
          avatarUrl: userInfo.avatarUrl || '',
          gender: userInfo.gender || 0
        }
      });

      const loginUser = {
        openid: result.openid,
        nickName: result.user.nickName,
        avatarUrl: result.user.avatarUrl,
        gamesPlayed: result.user.gamesPlayed || 0,
        gamesWon: result.user.gamesWon || 0,
        totalScore: result.user.totalScore || 0
      };

      getApp().globalData.user = loginUser;
      wx.setStorageSync('userInfo', loginUser);
      setState({ user: loginUser, score: loginUser.totalScore || 0 });

      wx.redirectTo({ url: '/pages/lobby/lobby' });
    } catch (error) {
      wx.showModal({
        title: '登录失败',
        content: error.message || '请检查云函数与数据库配置',
        showCancel: false
      });
    } finally {
      this.setData({ loading: false });
    }
  }
});
