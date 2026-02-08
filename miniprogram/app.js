const { setState } = require('./store/globalStore');

App({
  globalData: {
    envId: 'cloud1-9gf0kg4bcef8b41d',
    apiBaseUrl: '',
    wsUrl: '',
    user: null
  },

  onLaunch() {
    if (!wx.cloud) {
      wx.showModal({
        title: '提示',
        content: '当前基础库不支持云开发，请升级微信后重试。',
        showCancel: false
      });
      return;
    }

    wx.cloud.init({
      env: this.globalData.envId,
      traceUser: true
    });

    const user = wx.getStorageSync('userInfo');
    if (user && user.openid) {
      this.globalData.user = user;
      setState({ user, score: user.totalScore || 0 });
    }
  }
});
