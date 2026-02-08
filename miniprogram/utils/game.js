const { GAME_TYPES } = require('./constants');

function getGameMeta(gameType) {
  return GAME_TYPES.find((item) => item.code === gameType) || null;
}

function getGamePage(gameType) {
  const game = getGameMeta(gameType);
  return game ? game.page : '';
}

function getOpponent(players, selfOpenid) {
  if (!Array.isArray(players)) {
    return null;
  }
  return players.find((player) => player.openid !== selfOpenid) || null;
}

function getMe(players, selfOpenid) {
  if (!Array.isArray(players)) {
    return null;
  }
  return players.find((player) => player.openid === selfOpenid) || null;
}

function formatBoard(size, fill = '') {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => fill));
}

module.exports = {
  getGameMeta,
  getGamePage,
  getOpponent,
  getMe,
  formatBoard
};
