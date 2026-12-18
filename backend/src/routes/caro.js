const mongoose = require('mongoose');
const size = 13;
const schema = new mongoose.Schema({
  pair: { type: String, unique: true },
  players: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  state: { type: String, default: 'waiting' },
  moves: [Number],
  updatedAt: { type: Date, expires: 86400 },
}, { timestamps: true });
schema.index({ players: 1 });
const Game = mongoose.model('CaroGame', schema);

function won(moves, cell) {
  const mine = new Set(moves.filter((_, i) => i % 2 === moves.length % 2));
  for (const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]) {
    let count = 1;
    for (const sign of [-1,1]) {
      let x = cell % size, y = Math.floor(cell / size);
      for (;;) {
        x += dx*sign;
        y += dy*sign;
        if (x < 0 || x >= size || y < 0 || y >= size || !mine.has(y*size+x)) break;
        count++;
      }
    }
    if (count >= 5) return true;
  }
  return false;
}

module.exports = function registerCaro(router, { wrap, fail, requireFriend, notify, id }) {
  router.get('/caro', wrap(async (req, res) => {
    res.json(await Game.find({ players: req.user._id }).select('-pair').sort({ updatedAt: -1 }).lean());
  }));

  router.post('/caro/invite/:peer', wrap(async (req, res) => {
    const peer = await requireFriend(req, req.params.peer);
    const players = [req.user._id, peer._id];
    const pair = players.map(String).sort().join(':');
    let game;
    try {
      game = await Game.create({ pair, players });
    } catch (err) {
      if (err.code === 11000) fail('Hai bạn đã có một ván. Hãy mở lại ván đó.', 409);
      throw err;
    }
    await notify(peer._id, req.user._id, `${req.user.name} mời bạn chơi cờ caro.`, undefined, 'caro');
    res.status(201).json(game);
  }));

  router.post('/caro/:game', wrap(async (req, res) => {
    const game = await Game.findOne({ _id: id(req.params.game), players: req.user._id });
    if (!game) fail('Ván đã đóng hoặc không tồn tại.', 404);
    const side = game.players.findIndex(p => p.equals(req.user._id));
    const { action, cell, turn } = req.body || {};
    const filter = { _id: game._id, state: game.state, moves: { $size: game.moves.length } };
    if (action === 'leave') {
      await Game.deleteOne({ _id: game._id });
      return res.json(null);
    }
    await requireFriend(req, String(game.players[1-side]));
    let update;
    if (action === 'accept' && game.state === 'waiting' && side === 1) {
      update = { state: 'playing' };
    } else if (action === 'move' && game.state === 'playing') {
      if (turn !== game.moves.length || turn % 2 !== side) fail('Chưa đến lượt của bạn.', 409);
      if (!Number.isInteger(cell) || cell < 0 || cell >= size*size || game.moves.includes(cell)) fail('Ô không hợp lệ.');
      const state = won(game.moves, cell) || turn+1 === size*size ? 'finished' : 'playing';
      update = { $push: { moves: cell }, $set: { state } };
    } else fail('Không thể thực hiện thao tác này.', 409);
    const result = await Game.findOneAndUpdate(filter, update, { new: true });
    if (!result) fail('Ván đã thay đổi. Vui lòng thử lại.', 409);
    res.json(result);
  }));
};
