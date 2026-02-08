Page({
  data: {
    compact: false,
    ranks: [
      { name: 'Suki', score: 2400, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Aneka' },
      { name: 'Mike', score: 2150, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Bob' },
      { name: 'Jinx', score: 1980, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Caleb' },
      { name: '竞技玩家', score: 1280, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Felix', isMe: true },
      { name: 'Leo', score: 1100, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=David' }
    ]
  },

  onLoad() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ compact: (info.windowHeight || 390) <= 430 });
  },

  onBack() {
    wx.navigateBack({ delta: 1 });
  }
});
