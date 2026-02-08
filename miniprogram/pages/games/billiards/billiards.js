const { callCloud } = require('../../../utils/cloud');
const wsClient = require('../../../utils/wsClient');
const {
  vec,
  add,
  mul,
  sub,
  resolveBallCollision,
  resolveWallCollision,
  applyFriction,
  length
} = require('../../../utils/physics2d');

const db = wx.cloud.database();

const TABLE_W = 620;
const TABLE_H = 360;
const CUE_START = vec(120, 180);
const TARGET_SCORE = 8;

const POCKETS = [
  { x: 8, y: 8, r: 18 },
  { x: TABLE_W / 2, y: 6, r: 16 },
  { x: TABLE_W - 8, y: 8, r: 18 },
  { x: 8, y: TABLE_H - 8, r: 18 },
  { x: TABLE_W / 2, y: TABLE_H - 6, r: 16 },
  { x: TABLE_W - 8, y: TABLE_H - 8, r: 18 }
];

function createBalls() {
  return [
    { id: 'cue', pos: vec(CUE_START.x, CUE_START.y), vel: vec(0, 0), radius: 10, mass: 1, color: '#ffffff', active: true },
    { id: 'g1', pos: vec(430, 180), vel: vec(0, 0), radius: 10, mass: 1, color: '#00ff88', active: true },
    { id: 'g2', pos: vec(450, 168), vel: vec(0, 0), radius: 10, mass: 1, color: '#14f195', active: true },
    { id: 'g3', pos: vec(450, 192), vel: vec(0, 0), radius: 10, mass: 1, color: '#4dffa6', active: true },
    { id: 'y1', pos: vec(470, 156), vel: vec(0, 0), radius: 10, mass: 1, color: '#ffd700', active: true },
    { id: 'y2', pos: vec(470, 180), vel: vec(0, 0), radius: 10, mass: 1, color: '#ffea76', active: true },
    { id: 'y3', pos: vec(470, 204), vel: vec(0, 0), radius: 10, mass: 1, color: '#f3d347', active: true }
  ];
}

function serializeBalls(balls) {
  return balls.map((ball) => ({
    ...ball,
    pos: { x: ball.pos.x, y: ball.pos.y },
    vel: { x: ball.vel.x, y: ball.vel.y }
  }));
}

function deserializeBalls(raw = []) {
  return raw.map((ball) => ({
    ...ball,
    pos: vec(ball.pos.x, ball.pos.y),
    vel: vec(ball.vel.x, ball.vel.y),
    active: ball.active !== false
  }));
}

function isAnyBallMoving(balls) {
  return balls.some((ball) => ball.active !== false && length(ball.vel) > 0);
}

function countTargetBalls(balls) {
  return balls.filter((ball) => ball.id !== 'cue' && ball.active !== false).length;
}

function toScores(players = [], rawScores = []) {
  if (!players.length) {
    return [];
  }

  if (Array.isArray(rawScores) && rawScores.length && typeof rawScores[0] === 'number') {
    return players.map((_, index) => rawScores[index] || 0);
  }

  const scoreMap = {};
  if (Array.isArray(rawScores)) {
    rawScores.forEach((item) => {
      if (item && item.openid) {
        scoreMap[item.openid] = item.score || 0;
      }
    });
  }

  return players.map((player) => scoreMap[player.openid] || 0);
}

function toScoreRows(players = [], scores = []) {
  return players.map((player, index) => ({
    openid: player.openid,
    nickName: player.nickName,
    score: scores[index] || 0
  }));
}

function pickWinner(players, scores, shooterOpenid) {
  if (!players.length) {
    return '';
  }

  let winnerIndex = 0;
  for (let i = 1; i < scores.length; i += 1) {
    if ((scores[i] || 0) > (scores[winnerIndex] || 0)) {
      winnerIndex = i;
    }
  }

  const topScore = scores[winnerIndex] || 0;
  const sameTopCount = scores.filter((score) => score === topScore).length;
  if (sameTopCount > 1) {
    return shooterOpenid || players[winnerIndex].openid;
  }
  return players[winnerIndex].openid;
}

Page({
  data: {
    mode: 'online',
    roomId: '',
    room: {},
    user: {},
    players: [],
    scoreRows: [],
    scores: [],
    targetScore: TARGET_SCORE,
    turnOpenid: '',
    turnLabel: '-',
    winnerOpenid: '',
    winnerText: '',
    logs: [],
    meName: '我',
    oppName: '对手',
    meAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Felix',
    oppAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Opponent',
    meScore: 0,
    oppScore: 0,
    meBalls: [1, 2, 3, 4, 5],
    oppBalls: [1, 2, 3],
    rulerTicks: [1,2,3,4,5,6,7,8,9,10,11],
    power: 58,
    angle: 20,
    shooting: false,
    myTurn: false,
    canShoot: false,
    compact: false
  },

  onLoad(options) {
    const mode = options.mode === 'ai' ? 'ai' : 'online';
    const user = getApp().globalData.user || {};
    const roomId = options.roomId || '';

    if (!user.openid) {
      wx.redirectTo({ url: '/pages/login/login' });
      return;
    }

    this.balls = createBalls();
    this.pocketedCue = false;
    this.shotStats = { scored: 0, foul: false };
    this.onlineSeeded = false;

    const winInfo = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const compact = (winInfo.windowHeight || 390) <= 430;

    this.setData({
      mode,
      roomId,
      user,
      meName: user.nickName || '我',
      meAvatar: user.avatarUrl || 'https://api.dicebear.com/7.x/avataaars/svg?seed=Felix',
      compact
    });
    this.initCanvas();

    if (mode === 'ai') {
      this.initAiState();
      return;
    }

    if (!roomId) {
      wx.showToast({ title: '缺少房间信息', icon: 'none' });
      return;
    }

    this.watchRoom();
    this.initWs();
  },

  onUnload() {
    wsClient.close();
    if (this.unsubWs) {
      this.unsubWs();
      this.unsubWs = null;
    }
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    if (this.animTimer) {
      clearInterval(this.animTimer);
      this.animTimer = null;
    }
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
  },

  onShareAppMessage() {
    if (this.data.mode !== 'online') {
      return {
        title: '来一局策略桌球',
        path: '/pages/lobby/lobby'
      };
    }

    const roomNo = this.data.room.roomNo || '';
    return {
      title: `来玩策略桌球，房间号 ${roomNo}`,
      path: `/pages/room/room?roomNo=${roomNo}`
    };
  },

  initAiState() {
    const userName = this.data.user.nickName || '我';
    const players = [
      { openid: 'me', nickName: userName },
      { openid: 'ai', nickName: 'AI 对手' }
    ];
    const scores = [0, 0];
    const turnOpenid = 'me';

    this.setData({
      players,
      scores,
      scoreRows: toScoreRows(players, scores),
      logs: ['对局开始'],
      turnOpenid,
      turnLabel: userName,
      myTurn: true,
      canShoot: true,
      winnerOpenid: '',
      winnerText: '',
      meName: userName,
      oppName: 'AI 对手',
      meScore: 0,
      oppScore: 0
    }, () => {
      this.draw();
    });
  },

  initWs() {
    const wsUrl = getApp().globalData.wsUrl;
    if (!wsUrl) {
      return;
    }
    wsClient.connect(wsUrl);
    this.unsubWs = wsClient.onMessage((payload) => {
      if (!payload || payload.type !== 'billiards_sync' || payload.roomId !== this.data.roomId) {
        return;
      }
      const state = payload.state || payload;
      this.applyOnlineState(state);
    });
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

  async applyRoom(room) {
    const players = room.players || [];
    const state = room.gameState || {};
    const hasBalls = Array.isArray(state.balls) && state.balls.length;

    this.setData({ room });

    if (!hasBalls && room.status === 'playing' && room.createBy === this.data.user.openid && !this.onlineSeeded) {
      this.onlineSeeded = true;
      const seedPayload = {
        balls: serializeBalls(createBalls()),
        scores: players.map((player) => ({ openid: player.openid, nickName: player.nickName, score: 0 })),
        turnOpenid: players[0] ? players[0].openid : '',
        winnerOpenid: '',
        logs: ['开球'],
        targetScore: TARGET_SCORE
      };
      try {
        await callCloud('updateRoomState', {
          roomId: room._id,
          action: 'gameMove',
          payload: seedPayload
        });
      } catch (error) {
        this.onlineSeeded = false;
      }
    }

    this.applyOnlineState(state, players, room);
  },

  applyOnlineState(state = {}, playersArg, roomArg) {
    const players = playersArg || this.data.players || [];
    const scores = toScores(players, state.scores || this.data.scores);
    const turnOpenid = state.turnOpenid || (players[0] && players[0].openid) || '';
    const winnerOpenid = state.winnerOpenid || '';
    const targetScore = state.targetScore || this.data.targetScore || TARGET_SCORE;
    const logs = Array.isArray(state.logs) ? state.logs.slice(-8) : (this.data.logs || []);

    if (Array.isArray(state.balls) && state.balls.length) {
      this.balls = deserializeBalls(state.balls);
    }

    const me = this.data.user.openid;
    const myTurn = Boolean(me && turnOpenid && turnOpenid === me);
    const canShootInOnline = roomArg ? roomArg.status === 'playing' : (this.data.room.status === 'playing');
    const turnPlayer = players.find((player) => player.openid === turnOpenid);
    const winnerPlayer = players.find((player) => player.openid === winnerOpenid);
    const mePlayer = players.find((player) => player.openid === me) || {};
    const oppPlayer = players.find((player) => player.openid !== me) || {};
    const meScore = mePlayer.openid ? scores[players.findIndex((p) => p.openid === mePlayer.openid)] || 0 : (scores[0] || 0);
    const oppScore = oppPlayer.openid ? scores[players.findIndex((p) => p.openid === oppPlayer.openid)] || 0 : (scores[1] || 0);

    this.setData({
      ...(roomArg ? { room: roomArg } : {}),
      players,
      scores,
      scoreRows: toScoreRows(players, scores),
      turnOpenid,
      turnLabel: turnPlayer ? turnPlayer.nickName : '-',
      winnerOpenid,
      winnerText: winnerPlayer ? `${winnerPlayer.nickName} 获胜` : '',
      logs,
      targetScore,
      myTurn,
      canShoot: !this.data.shooting && !winnerOpenid && myTurn && canShootInOnline,
      meName: mePlayer.nickName || this.data.meName,
      oppName: oppPlayer.nickName || '对手',
      meAvatar: mePlayer.avatarUrl || this.data.meAvatar,
      oppAvatar: oppPlayer.avatarUrl || this.data.oppAvatar,
      meScore,
      oppScore
    }, () => {
      this.draw();
    });
  },

  initCanvas() {
    const query = wx.createSelectorQuery();
    query.select('#billiardsCanvas').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) {
        return;
      }

      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      const dpr = wx.getWindowInfo().pixelRatio;

      canvas.width = TABLE_W * dpr;
      canvas.height = TABLE_H * dpr;
      ctx.scale(dpr, dpr);

      this.canvas = canvas;
      this.ctx = ctx;
      this.draw();
    });
  },

  onPowerChange(event) {
    this.setData({ power: Number(event.detail.value) || 58 });
  },

  onPowerChanging(event) {
    this.setData({ power: Number(event.detail.value) || 58 }, () => this.draw());
  },

  onAngleChange(event) {
    this.setData({ angle: Number(event.detail.value) || 0 });
  },

  onAngleChanging(event) {
    this.setData({ angle: Number(event.detail.value) || 0 }, () => this.draw());
  },

  onFineLeft() {
    this.setData({ angle: (this.data.angle - 2 + 360) % 360 }, () => this.draw());
  },

  onFineRight() {
    this.setData({ angle: (this.data.angle + 2) % 360 }, () => this.draw());
  },

  onCanvasAim(event) {
    const cue = this.balls.find((ball) => ball.id === 'cue' && ball.active !== false);
    if (!cue || this.data.shooting || !this.data.canShoot) {
      return;
    }
    const x = event && event.detail ? event.detail.x : null;
    const y = event && event.detail ? event.detail.y : null;
    if (typeof x !== 'number' || typeof y !== 'number') {
      return;
    }

    const angle = Math.atan2(y - cue.pos.y, x - cue.pos.x) * 180 / Math.PI;
    this.setData({ angle: Math.round((angle + 360) % 360) }, () => this.draw());
  },

  getScoreByOpenid(openid) {
    const players = this.data.players || [];
    const idx = players.findIndex((p) => p.openid === openid);
    if (idx < 0) {
      return 0;
    }
    return this.data.scores[idx] || 0;
  },

  onRestartAi() {
    if (this.data.mode !== 'ai') {
      return;
    }
    this.balls = createBalls();
    this.pocketedCue = false;
    this.shotStats = { scored: 0, foul: false };
    this.initAiState();
  },

  onShoot() {
    if (this.data.mode === 'ai') {
      if (!this.data.canShoot || this.data.turnOpenid !== 'me') {
        return;
      }
      this.startShot(this.data.angle, this.data.power);
      return;
    }

    if (this.data.room.status !== 'playing') {
      wx.showToast({ title: '房间未开始', icon: 'none' });
      return;
    }

    if (!this.data.canShoot) {
      wx.showToast({ title: '等待你的回合', icon: 'none' });
      return;
    }

    this.startShot(this.data.angle, this.data.power);
  },

  startShot(angle, power) {
    if (this.data.shooting) {
      return;
    }

    const cue = this.balls.find((ball) => ball.id === 'cue');
    if (!cue) {
      return;
    }

    cue.active = true;
    cue.pos = vec(cue.pos.x, cue.pos.y);
    cue.vel = vec(cue.vel.x, cue.vel.y);

    this.pocketedCue = false;
    this.shotStats = { scored: 0, foul: false };

    const rad = (angle * Math.PI) / 180;
    const speed = power / 10;
    cue.vel = add(cue.vel, vec(Math.cos(rad) * speed, Math.sin(rad) * speed));

    this.setData({
      shooting: true,
      canShoot: false
    });

    this.startSimulation(() => {
      if (this.data.mode === 'ai') {
        this.finishAiShot();
      } else {
        this.finishOnlineShot();
      }
    });
  },

  startSimulation(onStop) {
    if (this.animTimer) {
      clearInterval(this.animTimer);
      this.animTimer = null;
    }

    this.animTimer = setInterval(() => {
      this.step();
      this.draw();

      if (!isAnyBallMoving(this.balls)) {
        clearInterval(this.animTimer);
        this.animTimer = null;
        if (typeof onStop === 'function') {
          onStop();
        }
      }
    }, 16);
  },

  step() {
    this.balls.forEach((ball) => {
      if (ball.active === false) {
        return;
      }
      ball.pos = add(ball.pos, mul(ball.vel, 1));
      resolveWallCollision(ball, TABLE_W, TABLE_H);
    });

    for (let i = 0; i < this.balls.length; i += 1) {
      for (let j = i + 1; j < this.balls.length; j += 1) {
        const ballA = this.balls[i];
        const ballB = this.balls[j];
        if (ballA.active === false || ballB.active === false) {
          continue;
        }
        resolveBallCollision(ballA, ballB);
      }
    }

    this.balls.forEach((ball) => {
      if (ball.active === false) {
        return;
      }

      for (let i = 0; i < POCKETS.length; i += 1) {
        const pocket = POCKETS[i];
        const delta = sub(ball.pos, pocket);
        if (length(delta) > pocket.r) {
          continue;
        }

        ball.active = false;
        ball.vel = vec(0, 0);
        if (ball.id === 'cue') {
          this.pocketedCue = true;
          this.shotStats.foul = true;
        } else {
          this.shotStats.scored += 1;
        }
        break;
      }
    });

    this.balls.forEach((ball) => {
      if (ball.active === false) {
        return;
      }
      applyFriction(ball);
    });
  },

  finishAiShot() {
    const cue = this.balls.find((ball) => ball.id === 'cue');
    if (cue && this.pocketedCue) {
      cue.active = true;
      cue.pos = vec(CUE_START.x, CUE_START.y);
      cue.vel = vec(0, 0);
    }

    const players = this.data.players;
    const scores = this.data.scores.slice();
    const shooter = this.data.turnOpenid;
    const shooterIndex = players.findIndex((player) => player.openid === shooter);
    const scored = this.shotStats.scored;
    const foul = this.shotStats.foul;

    if (shooterIndex >= 0 && scored > 0 && !foul) {
      scores[shooterIndex] = (scores[shooterIndex] || 0) + scored;
    }

    let winnerOpenid = '';
    if (shooterIndex >= 0 && (scores[shooterIndex] || 0) >= this.data.targetScore) {
      winnerOpenid = shooter;
    }

    const remainingTargets = countTargetBalls(this.balls);
    if (!winnerOpenid && remainingTargets === 0) {
      winnerOpenid = pickWinner(players, scores, shooter);
    }

    let nextTurn = shooter;
    if (!winnerOpenid && (foul || scored === 0)) {
      nextTurn = shooter === 'me' ? 'ai' : 'me';
    }

    const shooterName = (players[shooterIndex] && players[shooterIndex].nickName) || '玩家';
    const actionText = foul ? '犯规' : (scored > 0 ? `进球 +${scored}` : '未得分');
    const logs = this.data.logs.concat(`${shooterName}：${actionText}`).slice(-8);

    const turnPlayer = players.find((player) => player.openid === nextTurn);
    const winnerPlayer = players.find((player) => player.openid === winnerOpenid);

    this.setData({
      shooting: false,
      scores,
      scoreRows: toScoreRows(players, scores),
      turnOpenid: nextTurn,
      turnLabel: turnPlayer ? turnPlayer.nickName : '-',
      winnerOpenid,
      winnerText: winnerPlayer ? `${winnerPlayer.nickName} 获胜` : '',
      logs,
      myTurn: nextTurn === 'me',
      canShoot: !winnerOpenid && nextTurn === 'me',
      meScore: scores[0] || 0,
      oppScore: scores[1] || 0
    }, () => {
      this.draw();
      if (winnerOpenid) {
        wx.showToast({ title: winnerPlayer ? `${winnerPlayer.nickName} 胜利` : '对局结束', icon: 'none' });
      } else if (nextTurn === 'ai') {
        this.triggerAiShot();
      }
    });
  },

  finishOnlineShot() {
    const cue = this.balls.find((ball) => ball.id === 'cue');
    if (cue && this.pocketedCue) {
      cue.active = true;
      cue.pos = vec(CUE_START.x, CUE_START.y);
      cue.vel = vec(0, 0);
    }

    const players = this.data.players;
    const scores = this.data.scores.slice();
    const shooter = this.data.turnOpenid;
    const shooterIndex = players.findIndex((player) => player.openid === shooter);
    const scored = this.shotStats.scored;
    const foul = this.shotStats.foul;

    if (shooterIndex >= 0 && scored > 0 && !foul) {
      scores[shooterIndex] = (scores[shooterIndex] || 0) + scored;
    }

    let winnerOpenid = '';
    if (shooterIndex >= 0 && (scores[shooterIndex] || 0) >= this.data.targetScore) {
      winnerOpenid = shooter;
    }

    const remainingTargets = countTargetBalls(this.balls);
    if (!winnerOpenid && remainingTargets === 0) {
      winnerOpenid = pickWinner(players, scores, shooter);
    }

    const opponent = players.find((player) => player.openid !== shooter);
    let nextTurn = shooter;
    if (!winnerOpenid && (foul || scored === 0)) {
      nextTurn = opponent ? opponent.openid : shooter;
    }

    const shooterName = (players[shooterIndex] && players[shooterIndex].nickName) || '玩家';
    const actionText = foul ? '犯规' : (scored > 0 ? `进球 +${scored}` : '未得分');
    const logs = this.data.logs.concat(`${shooterName}：${actionText}`).slice(-8);

    const payload = {
      balls: serializeBalls(this.balls),
      scores: players.map((player, index) => ({
        openid: player.openid,
        nickName: player.nickName,
        score: scores[index] || 0
      })),
      turnOpenid: nextTurn,
      winnerOpenid,
      logs,
      targetScore: this.data.targetScore
    };

    this.setData({ shooting: false }, () => {
      this.applyOnlineState(payload, players, this.data.room);
    });

    wsClient.send({
      type: 'billiards_sync',
      roomId: this.data.roomId,
      state: payload
    });

    callCloud('updateRoomState', {
      roomId: this.data.roomId,
      action: 'gameMove',
      payload
    }).catch((error) => {
      wx.showToast({ title: error.message || '同步失败', icon: 'none' });
    });

    if (winnerOpenid) {
      callCloud('finishGame', {
        roomId: this.data.roomId,
        winnerOpenid,
        gameSummary: {
          gameType: 'billiards',
          targetScore: this.data.targetScore,
          scores: payload.scores
        }
      }).catch(() => {});
    }
  },

  triggerAiShot() {
    if (this.data.mode !== 'ai' || this.data.turnOpenid !== 'ai' || this.data.winnerOpenid) {
      return;
    }

    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }

    this.aiTimer = setTimeout(() => {
      const { angle, power } = this.getAiShot();
      this.setData({ angle, power }, () => {
        this.startShot(angle, power);
      });
    }, 700);
  },

  getAiShot() {
    const cue = this.balls.find((ball) => ball.id === 'cue' && ball.active !== false);
    const targets = this.balls.filter((ball) => ball.id !== 'cue' && ball.active !== false);
    if (!cue || !targets.length) {
      return {
        angle: Math.floor(Math.random() * 360),
        power: 52
      };
    }

    let nearest = targets[0];
    let nearestDist = Infinity;
    targets.forEach((ball) => {
      const dist = length(sub(ball.pos, cue.pos));
      if (dist < nearestDist) {
        nearest = ball;
        nearestDist = dist;
      }
    });

    const dir = sub(nearest.pos, cue.pos);
    const baseAngle = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
    return {
      angle: Math.round(baseAngle + (Math.random() * 24 - 12)),
      power: 46 + Math.floor(Math.random() * 28)
    };
  },

  draw() {
    if (!this.ctx) {
      return;
    }

    const ctx = this.ctx;
    const cx = TABLE_W / 2;
    const cy = TABLE_H / 2;
    ctx.clearRect(0, 0, TABLE_W, TABLE_H);

    const outerGrad = ctx.createLinearGradient(0, 0, TABLE_W, TABLE_H);
    outerGrad.addColorStop(0, '#3a2317');
    outerGrad.addColorStop(1, '#24170f');
    ctx.fillStyle = outerGrad;
    ctx.fillRect(0, 0, TABLE_W, TABLE_H);

    const feltGrad = ctx.createRadialGradient(cx, cy, 80, cx, cy, TABLE_W * 0.6);
    feltGrad.addColorStop(0, '#166445');
    feltGrad.addColorStop(1, '#0b3d2b');
    ctx.fillStyle = feltGrad;
    ctx.fillRect(14, 14, TABLE_W - 28, TABLE_H - 28);

    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, TABLE_W - 16, TABLE_H - 16);

    ctx.strokeStyle = 'rgba(255,215,0,0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, TABLE_W - 36, TABLE_H - 36);

    POCKETS.forEach((pocket) => {
      ctx.beginPath();
      ctx.arc(pocket.x, pocket.y, pocket.r, 0, Math.PI * 2);
      ctx.fillStyle = '#101010';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pocket.x, pocket.y, pocket.r * 0.65, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fill();
    });

    this.balls.forEach((ball) => {
      if (ball.active === false) {
        return;
      }

      ctx.beginPath();
      ctx.arc(ball.pos.x + ball.radius * 0.3, ball.pos.y + ball.radius * 0.3, ball.radius * 1.02, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fill();

      const grad = ctx.createRadialGradient(
        ball.pos.x - ball.radius * 0.4,
        ball.pos.y - ball.radius * 0.4,
        1,
        ball.pos.x,
        ball.pos.y,
        ball.radius * 1.25
      );
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.15, ball.color);
      grad.addColorStop(0.8, ball.color);
      grad.addColorStop(1, '#111111');

      ctx.beginPath();
      ctx.arc(ball.pos.x, ball.pos.y, ball.radius, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(
        ball.pos.x - ball.radius * 0.45,
        ball.pos.y - ball.radius * 0.45,
        ball.radius * 0.2,
        ball.radius * 0.13,
        0,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fill();
    });

    const cue = this.balls.find((ball) => ball.id === 'cue' && ball.active !== false);
    if (!cue || this.data.shooting || !this.data.canShoot) {
      return;
    }

    const rad = (this.data.angle * Math.PI) / 180;
    const guideLen = 48 + this.data.power * 1.1;
    const toX = cue.pos.x + Math.cos(rad) * guideLen;
    const toY = cue.pos.y + Math.sin(rad) * guideLen;

    ctx.beginPath();
    ctx.moveTo(cue.pos.x, cue.pos.y);
    ctx.lineTo(toX, toY);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.save();
    ctx.translate(cue.pos.x, cue.pos.y);
    ctx.rotate(rad + Math.PI);
    const pull = 20 + (this.data.power / 100) * 70;
    ctx.translate(pull, 0);

    const stickLen = 240;
    const stickW1 = 5;
    const stickW2 = 11;
    const stickGrad = ctx.createLinearGradient(0, -stickW2 / 2, 0, stickW2 / 2);
    stickGrad.addColorStop(0, '#5d4037');
    stickGrad.addColorStop(0.45, '#a1887f');
    stickGrad.addColorStop(1, '#3e2723');

    ctx.beginPath();
    ctx.moveTo(0, -stickW1 / 2);
    ctx.lineTo(stickLen, -stickW2 / 2);
    ctx.lineTo(stickLen, stickW2 / 2);
    ctx.lineTo(0, stickW1 / 2);
    ctx.closePath();
    ctx.fillStyle = stickGrad;
    ctx.fill();

    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(-3, -stickW1 / 2, 3, stickW1);
    ctx.fillStyle = '#eee';
    ctx.fillRect(0, -stickW1 / 2, 6, stickW1);
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(stickLen * 0.72, -stickW2 / 2, stickLen * 0.22, stickW2);
    ctx.restore();
  },

  onBack() {
    wx.navigateBack({ delta: 1 });
  }
});
