class WsClient {
  constructor() {
    this.socketTask = null;
    this.listeners = [];
    this.connected = false;
  }

  connect(url) {
    if (!url) {
      return;
    }
    if (this.socketTask) {
      this.close();
    }

    this.socketTask = wx.connectSocket({
      url,
      timeout: 10000
    });

    this.socketTask.onOpen(() => {
      this.connected = true;
    });

    this.socketTask.onMessage((event) => {
      let payload = null;
      try {
        payload = JSON.parse(event.data);
      } catch (error) {
        payload = event.data;
      }

      this.listeners.forEach((listener) => listener(payload));
    });

    this.socketTask.onClose(() => {
      this.connected = false;
      this.socketTask = null;
    });

    this.socketTask.onError(() => {
      this.connected = false;
    });
  }

  send(data) {
    if (!this.socketTask || !this.connected) {
      return;
    }

    this.socketTask.send({
      data: typeof data === 'string' ? data : JSON.stringify(data)
    });
  }

  onMessage(callback) {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter((item) => item !== callback);
    };
  }

  close() {
    if (this.socketTask) {
      try {
        this.socketTask.close({ code: 1000, reason: 'manual close' });
      } catch (error) {
        console.warn(error);
      }
      this.socketTask = null;
      this.connected = false;
    }
  }
}

module.exports = new WsClient();
