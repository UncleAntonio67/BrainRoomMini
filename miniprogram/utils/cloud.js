function callCloud(name, data = {}) {
  return wx.cloud
    .callFunction({ name, data })
    .then((res) => {
      if (!res || !res.result) {
        throw new Error('云函数返回为空');
      }

      if (res.result.success === false) {
        throw new Error(res.result.message || '请求失败');
      }

      return res.result;
    })
    .catch((error) => {
      const message = (error && (error.message || error.errMsg)) || '云函数调用失败';
      throw new Error(message);
    });
}

module.exports = {
  callCloud
};
