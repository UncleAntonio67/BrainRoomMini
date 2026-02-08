function vec(x = 0, y = 0) {
  return { x, y };
}

function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

function mul(a, scalar) {
  return { x: a.x * scalar, y: a.y * scalar };
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y;
}

function length(a) {
  return Math.sqrt(a.x * a.x + a.y * a.y);
}

function normalize(a) {
  const len = length(a);
  if (len === 0) {
    return { x: 0, y: 0 };
  }
  return { x: a.x / len, y: a.y / len };
}

function resolveBallCollision(ballA, ballB, restitution = 0.9) {
  const normal = sub(ballB.pos, ballA.pos);
  const dist = length(normal);
  const minDist = ballA.radius + ballB.radius;

  if (dist === 0 || dist > minDist) {
    return;
  }

  const n = normalize(normal);
  const relVel = sub(ballB.vel, ballA.vel);
  const speedAlongNormal = dot(relVel, n);

  if (speedAlongNormal > 0) {
    return;
  }

  const impulseMag = (-(1 + restitution) * speedAlongNormal) / (1 / ballA.mass + 1 / ballB.mass);
  const impulse = mul(n, impulseMag);

  ballA.vel = sub(ballA.vel, mul(impulse, 1 / ballA.mass));
  ballB.vel = add(ballB.vel, mul(impulse, 1 / ballB.mass));

  const penetration = minDist - dist;
  const correction = mul(n, penetration / 2);
  ballA.pos = sub(ballA.pos, correction);
  ballB.pos = add(ballB.pos, correction);
}

function resolveWallCollision(ball, tableWidth, tableHeight, restitution = 0.82) {
  if (ball.pos.x - ball.radius < 0) {
    ball.pos.x = ball.radius;
    ball.vel.x = Math.abs(ball.vel.x) * restitution;
  }

  if (ball.pos.x + ball.radius > tableWidth) {
    ball.pos.x = tableWidth - ball.radius;
    ball.vel.x = -Math.abs(ball.vel.x) * restitution;
  }

  if (ball.pos.y - ball.radius < 0) {
    ball.pos.y = ball.radius;
    ball.vel.y = Math.abs(ball.vel.y) * restitution;
  }

  if (ball.pos.y + ball.radius > tableHeight) {
    ball.pos.y = tableHeight - ball.radius;
    ball.vel.y = -Math.abs(ball.vel.y) * restitution;
  }
}

function applyFriction(ball, friction = 0.985, minSpeed = 0.03) {
  ball.vel.x *= friction;
  ball.vel.y *= friction;
  if (Math.abs(ball.vel.x) < minSpeed) {
    ball.vel.x = 0;
  }
  if (Math.abs(ball.vel.y) < minSpeed) {
    ball.vel.y = 0;
  }
}

module.exports = {
  vec,
  add,
  sub,
  mul,
  dot,
  length,
  normalize,
  resolveBallCollision,
  resolveWallCollision,
  applyFriction
};
