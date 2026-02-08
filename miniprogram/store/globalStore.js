const state = {
  user: null,
  score: 0,
  token: ''
};

const listeners = new Set();

function getState() {
  return state;
}

function setState(patch = {}) {
  Object.assign(state, patch);
  listeners.forEach((listener) => {
    try {
      listener(state);
    } catch (error) {
      console.warn('GlobalStore listener error:', error);
    }
  });
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

module.exports = {
  getState,
  setState,
  subscribe
};
