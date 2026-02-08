const { callCloud } = require('../../../utils/cloud');
const { formatBoard } = require('../../../utils/game');

const db = wx.cloud.database();

function checkWinner(board) {
  const lines = [
    [[0, 0], [0, 1], [0, 2]],
    [[1, 0], [1, 1], [1, 2]],
    [[2, 0], [2, 1], [2, 2]],
    [[0, 0], [1, 0], [2, 0]],
    [[0, 1], [1, 1], [2, 1]],
    [[0, 2], [1, 2], [2, 2]],
    [[0, 0], [1, 1], [2, 2]],
    [[0, 2], [1, 1], [2, 0]]
  ];

  for (const line of lines) {
    const [a, b, c] = line;
    const av = board[a[0]][a[1]];
    const bv = board[b[0]][b[1]];
    const cv = board[c[0]][c[1]];
    if (av && av === bv && bv === cv) {
      return av;
    }
  }
  return '';
}

function isDraw(board) {
  return board.every((row) => row.every((cell) => Boolean(cell)));
}

function findAiMove(board) {
  for (let r = 0; r < board.length; r += 1) {
    for (let c = 0; c < board[r].length; c += 1) {
      if (!board[r][c]) {
        return { r, c };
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
    board: formatBoard(3, ''),
    mySymbol: 'X',
    currentTurn: 'X',
    winner: '',
    draw: false,
    submitting: false
  },

  onLoad(options) {
    const mode = options.mode === 'ai' ? 'ai' : 'online';
    const roomId = options.roomId || '';
    const user = getApp().globalData.user;

    if (!user || !user.openid) {
      wx.redirectTo({ url: '/pages/login/login' });
      return;
    }

    this.setData({ mode, roomId, user });

    if (mode === 'ai') {
      this.resetAiBoard();
      return;
    }

    if (!roomId) {
      wx.navigateBack({ delta: 1 });
      return;
    }

    this.watchRoom();
  },

  onUnload() {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
  },

  resetAiBoard() {
    this.setData({
      board: formatBoard(3, ''),
      mySymbol: 'X',
      currentTurn: 'X',
      winner: '',
      draw: false
    });
  },

  watchRoom() {
    this.watcher = db.collection('brm_rooms').doc(this.data.roomId).watch({
      onChange: (snapshot) => {
        const room = snapshot.docs && snapshot.docs[0];
        if (!room) {
          wx.navigateBack({ delta: 2 });
          return;
        }
        this.applyRoom(room);
      },
      onError: () => wx.showToast({ title: '监听异常', icon: 'none' })
    });
  },

  applyRoom(room) {
    const players = room.players || [];
    const myIndex = players.findIndex((player) => player.openid === this.data.user.openid);
    const state = room.gameState || {};

    this.setData({
      room,
      mySymbol: myIndex === 0 ? 'X' : 'O',
      board: state.board || formatBoard(3, ''),
      currentTurn: state.currentTurn || 'X',
      winner: state.winner || '',
      draw: Boolean(state.draw)
    });
  },

  async onTapCell(event) {
    const row = Number(event.currentTarget.dataset.r);
    const col = Number(event.currentTarget.dataset.c);

    if (this.data.mode === 'ai') {
      this.playAiTurn(row, col);
      return;
    }

    await this.playOnlineTurn(row, col);
  },

  playAiTurn(row, col) {
    const { board, winner, draw, currentTurn } = this.data;
    if (winner || draw || currentTurn !== 'X' || board[row][col]) {
      return;
    }

    const nextBoard = board.map((line) => line.slice());
    nextBoard[row][col] = 'X';

    const playerWin = checkWinner(nextBoard);
    if (playerWin) {
      this.setData({ board: nextBoard, winner: playerWin, currentTurn: 'X', draw: false });
      return;
    }

    if (isDraw(nextBoard)) {
      this.setData({ board: nextBoard, draw: true, currentTurn: 'X', winner: '' });
      return;
    }

    const aiMove = findAiMove(nextBoard);
    if (!aiMove) {
      this.setData({ board: nextBoard, draw: true, currentTurn: 'X', winner: '' });
      return;
    }

    nextBoard[aiMove.r][aiMove.c] = 'O';
    const aiWin = checkWinner(nextBoard);
    const nextDraw = !aiWin && isDraw(nextBoard);

    this.setData({
      board: nextBoard,
      winner: aiWin || '',
      draw: nextDraw,
      currentTurn: 'X'
    });
  },

  async playOnlineTurn(row, col) {
    if (this.data.submitting) {
      return;
    }

    const { board, mySymbol, currentTurn, winner, draw, room } = this.data;

    if (room.status !== 'playing') {
      wx.showToast({ title: '对局未开始', icon: 'none' });
      return;
    }
    if (winner || draw) {
      wx.showToast({ title: '对局已结束', icon: 'none' });
      return;
    }
    if (currentTurn !== mySymbol) {
      wx.showToast({ title: '还没到你', icon: 'none' });
      return;
    }
    if (board[row][col]) {
      return;
    }

    const nextBoard = board.map((line) => line.slice());
    nextBoard[row][col] = mySymbol;
    const nextWinner = checkWinner(nextBoard);
    const nextDraw = !nextWinner && isDraw(nextBoard);
    const nextTurn = mySymbol === 'X' ? 'O' : 'X';

    this.setData({ submitting: true });
    try {
      await callCloud('updateRoomState', {
        roomId: this.data.roomId,
        action: 'gameMove',
        payload: {
          board: nextBoard,
          currentTurn: nextWinner || nextDraw ? mySymbol : nextTurn,
          winner: nextWinner,
          draw: nextDraw
        }
      });
    } catch (error) {
      wx.showToast({ title: error.message || '落子失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  async onSettle() {
    const { winner, draw, room } = this.data;
    if ((!winner && !draw) || room.finishedBy) {
      return;
    }

    const players = room.players || [];
    let winnerOpenid = '';

    if (!draw) {
      const winnerPlayer = winner === 'X' ? players[0] : players[1];
      if (winnerPlayer) {
        winnerOpenid = winnerPlayer.openid;
      }
    }

    try {
      await callCloud('finishGame', {
        roomId: room._id,
        winnerOpenid,
        gameSummary: {
          gameType: room.gameType,
          label: '井字棋对局',
          draw: Boolean(draw)
        }
      });
      wx.showToast({ title: '结算完成', icon: 'success' });
    } catch (error) {
      wx.showToast({ title: error.message || '结算失败', icon: 'none' });
    }
  },

  onRestartAi() {
    this.resetAiBoard();
  },

  onBackRoom() {
    wx.navigateBack({ delta: 1 });
  }
});
