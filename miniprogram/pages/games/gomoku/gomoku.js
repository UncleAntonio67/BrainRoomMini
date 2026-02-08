const { callCloud } = require('../../../utils/cloud');
const { formatBoard } = require('../../../utils/game');
const wsClient = require('../../../utils/wsClient');

const db = wx.cloud.database();

const SIZE = 15;
const CELL = 20;
const PADDING = 20;

function checkFive(board, row, col, symbol) {
  const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
  for (const [dx, dy] of dirs) {
    let count = 1;
    let x = row + dx;
    let y = col + dy;
    while (x >= 0 && x < SIZE && y >= 0 && y < SIZE && board[x][y] === symbol) {
      count += 1;
      x += dx;
      y += dy;
    }
    x = row - dx;
    y = col - dy;
    while (x >= 0 && x < SIZE && y >= 0 && y < SIZE && board[x][y] === symbol) {
      count += 1;
      x -= dx;
      y -= dy;
    }
    if (count >= 5) {
      return true;
    }
  }
  return false;
}

function findAiMove(board) {
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      if (!board[row][col]) {
        return { row, col };
      }
    }
  }
  return null;
}

Page({
  data: {
    mode: 'online',
    roomId: '',
    room: {},
    user: {},
    board: formatBoard(SIZE, ''),
    mySymbol: 'B',
    currentTurn: 'B',
    winner: '',
    selfAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Felix',
    oppAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Opponent',
    compact: false
  },

  onLoad(options) {
    const mode = options.mode === 'ai' ? 'ai' : 'online';
    const roomId = options.roomId || '';
    const user = getApp().globalData.user;
    this.setData({
      mode,
      roomId,
      user,
      selfAvatar: (user && user.avatarUrl) || 'https://api.dicebear.com/7.x/avataaars/svg?seed=Felix',
      oppAvatar: mode === 'ai' ? 'https://api.dicebear.com/7.x/avataaars/svg?seed=Robot' : 'https://api.dicebear.com/7.x/avataaars/svg?seed=Opponent'
    });

    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ compact: (info.windowHeight || 390) <= 430 });

    this.initCanvas();

    if (mode === 'ai') {
      this.resetAi();
      return;
    }

    this.watchRoom();
    this.initWs();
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

  initWs() {
    const wsUrl = getApp().globalData.wsUrl;
    if (!wsUrl) {
      return;
    }
    wsClient.connect(wsUrl);
    this.unsubWs = wsClient.onMessage((payload) => {
      if (payload && payload.type === 'gomoku_sync' && payload.roomId === this.data.roomId) {
        this.applyRoom(payload.room);
      }
    });
  },

  async initCanvas() {
    const query = wx.createSelectorQuery();
    query.select('#gomokuCanvas').fields({ node: true, size: true }).exec((res) => {
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      const dpr = wx.getWindowInfo().pixelRatio;
      const width = PADDING * 2 + CELL * (SIZE - 1);
      const height = width;

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.scale(dpr, dpr);

      this.canvas = canvas;
      this.ctx = ctx;
      this.drawBoard();
    });
  },

  drawBoard() {
    if (!this.ctx) {
      return;
    }
    const ctx = this.ctx;
    const width = PADDING * 2 + CELL * (SIZE - 1);

    ctx.clearRect(0, 0, width, width);
    const woodGrad = ctx.createLinearGradient(0, 0, width, width);
    woodGrad.addColorStop(0, '#d8b36a');
    woodGrad.addColorStop(1, '#b88b45');
    ctx.fillStyle = woodGrad;
    ctx.fillRect(0, 0, width, width);

    ctx.fillStyle = 'rgba(93,64,55,0.08)';
    for (let i = 0; i < 18; i += 1) {
      const y = i * (width / 18) + ((i % 2) ? 2 : -2);
      ctx.fillRect(0, y, width, 2);
    }

    ctx.strokeStyle = 'rgba(66,38,15,0.55)';
    for (let i = 0; i < SIZE; i += 1) {
      const p = PADDING + i * CELL;
      ctx.beginPath();
      ctx.moveTo(PADDING, p);
      ctx.lineTo(width - PADDING, p);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(p, PADDING);
      ctx.lineTo(p, width - PADDING);
      ctx.stroke();
    }

    const stars = [
      [3, 3], [7, 3], [11, 3],
      [3, 7], [7, 7], [11, 7],
      [3, 11], [7, 11], [11, 11]
    ];
    ctx.fillStyle = 'rgba(66,38,15,0.75)';
    stars.forEach(([x, y]) => {
      ctx.beginPath();
      ctx.arc(PADDING + x * CELL, PADDING + y * CELL, 2.1, 0, Math.PI * 2);
      ctx.fill();
    });

    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const v = this.data.board[row][col];
        if (!v) {
          continue;
        }
        const x = PADDING + col * CELL;
        const y = PADDING + row * CELL;
        ctx.beginPath();
        ctx.arc(x + 1.5, y + 1.5, 7.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fill();

        const pieceGrad = ctx.createRadialGradient(x - 2.5, y - 2.5, 0.8, x, y, 8.5);
        if (v === 'B') {
          pieceGrad.addColorStop(0, '#4b5563');
          pieceGrad.addColorStop(0.35, '#1f2937');
          pieceGrad.addColorStop(1, '#030712');
        } else {
          pieceGrad.addColorStop(0, '#fffef0');
          pieceGrad.addColorStop(0.55, '#f3f4f6');
          pieceGrad.addColorStop(1, '#9ca3af');
        }

        ctx.beginPath();
        ctx.arc(x, y, 7.2, 0, Math.PI * 2);
        ctx.fillStyle = pieceGrad;
        ctx.fill();
      }
    }
  },

  watchRoom() {
    this.watcher = db.collection('brm_rooms').doc(this.data.roomId).watch({
      onChange: (snapshot) => {
        const room = snapshot.docs && snapshot.docs[0];
        if (!room) {
          return;
        }
        this.applyRoom(room);
      },
      onError: () => {}
    });
  },

  applyRoom(room) {
    const players = room.players || [];
    const myIndex = players.findIndex((item) => item.openid === this.data.user.openid);
    const state = room.gameState || {};
    this.setData({
      room,
      mySymbol: myIndex === 0 ? 'B' : 'W',
      board: state.board || formatBoard(SIZE, ''),
      currentTurn: state.currentTurn || 'B',
      winner: state.winner || '',
      oppAvatar: (players[myIndex === 0 ? 1 : 0] && players[myIndex === 0 ? 1 : 0].avatarUrl) || this.data.oppAvatar
    }, () => this.drawBoard());
  },

  resetAi() {
    this.setData({
      board: formatBoard(SIZE, ''),
      currentTurn: 'B',
      mySymbol: 'B',
      winner: ''
    }, () => this.drawBoard());
  },

  onCanvasTap(event) {
    const x = event.detail.x;
    const y = event.detail.y;
    const col = Math.round((x - PADDING) / CELL);
    const row = Math.round((y - PADDING) / CELL);

    if (row < 0 || row >= SIZE || col < 0 || col >= SIZE) {
      return;
    }

    if (this.data.mode === 'ai') {
      this.playAi(row, col);
      return;
    }

    this.playOnline(row, col);
  },

  playAi(row, col) {
    const board = this.data.board.map((line) => line.slice());
    if (board[row][col] || this.data.winner) {
      return;
    }

    board[row][col] = 'B';
    if (checkFive(board, row, col, 'B')) {
      this.setData({ board, winner: 'B' }, () => this.drawBoard());
      return;
    }

    const ai = findAiMove(board);
    if (!ai) {
      this.setData({ board }, () => this.drawBoard());
      return;
    }

    board[ai.row][ai.col] = 'W';
    const aiWin = checkFive(board, ai.row, ai.col, 'W');

    this.setData({ board, winner: aiWin ? 'W' : '' }, () => this.drawBoard());
  },

  async playOnline(row, col) {
    const { board, mySymbol, currentTurn, winner, room } = this.data;
    if (winner || room.status !== 'playing' || currentTurn !== mySymbol || board[row][col]) {
      return;
    }

    const nextBoard = board.map((line) => line.slice());
    nextBoard[row][col] = mySymbol;
    const hasWinner = checkFive(nextBoard, row, col, mySymbol);

    await callCloud('updateRoomState', {
      roomId: this.data.roomId,
      action: 'gameMove',
      payload: {
        board: nextBoard,
        currentTurn: hasWinner ? mySymbol : (mySymbol === 'B' ? 'W' : 'B'),
        winner: hasWinner ? mySymbol : ''
      }
    });
  },

  onRestartAi() {
    this.resetAi();
  },

  onBack() {
    wx.navigateBack({ delta: 1 });
  }
});
