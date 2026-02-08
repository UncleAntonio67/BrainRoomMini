const { getState } = require('../store/globalStore');

function request(options = {}) {
  const app = getApp();
  const globalState = getState();
  const baseUrl = (app.globalData && app.globalData.apiBaseUrl) || '';
  const token = globalState.token || '';

  return new Promise((resolve, reject) => {
    wx.request({
      url: `${baseUrl}${options.url || ''}`,
      method: options.method || 'GET',
      data: options.data || {},
      timeout: options.timeout || 10000,
      header: {
        'content-type': 'application/json',
        Authorization: token ? `Bearer ${token}` : '',
        ...(options.header || {})
      },
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
          return;
        }
        reject(new Error((res.data && res.data.message) || `HTTP ${res.statusCode}`));
      },
      fail: (err) => {
        reject(new Error(err.errMsg || '网络请求失败'));
      }
    });
  });
}

module.exports = {
  request
};
