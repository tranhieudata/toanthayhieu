const mongoose = require('mongoose');

const crops = [
  { name: 'Cà rốt', cost: 0, price: 5, seconds: 30, level: 1 },
  { name: 'Bắp', cost: 4, price: 15, seconds: 90, level: 1 },
  { name: 'Dâu tây', cost: 10, price: 34, seconds: 240, level: 2 },
  { name: 'Bí đỏ', cost: 20, price: 75, seconds: 600, level: 3 },
];
const egg = { name: 'Trứng gà', price: 30, seconds: 300 };
const coopCost = 90;
const levelOf = xp => 1 + Math.floor(xp / 10);
const landCost = count => 15 * (count - 2);
const orders = [
  [[0, 2]], [[0, 1], [1, 2]], [[1, 3]], [[2, 2], [0, 1]], [[2, 3]], [[3, 2], [1, 2]],
];

function orderFor(farm) {
  const available = orders.filter(items => items.every(([i]) => crops[i].level <= levelOf(farm.xp)));
  const items = available[farm.delivered % available.length];
  return { items, reward: Math.ceil(items.reduce((sum,[i,n]) => sum + crops[i].price*n, 0) * 1.6) };
}

const Farm = mongoose.model('CommunityFarm', new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  coins: { type: Number, default: 25 },
  xp: { type: Number, default: 0 },
  delivered: { type: Number, default: 0 },
  stock: { type: [Number], default: () => [0,0,0,0,0] },
  plots: { type: [{ _id: false, crop: Number, ready: Number, watered: Boolean }],
    default: () => [{ crop: 0, ready: Date.now(), watered: true }, { crop: -1 }, { crop: -1 }] },
  eggAt: { type: Number, default: 0 },
}, { timestamps: true, optimisticConcurrency: true }));

function snapshot(farm) {
  const { coins, xp, stock, plots, delivered, eggAt, __v } = farm;
  return { version: __v, now: Date.now(), coins, xp, stock, plots: plots.map(p => p.crop < 0 ? null : p), delivered, eggAt,
    crops, egg, coopCost, level: levelOf(xp), landCost: landCost(plots.length), order: orderFor(farm) };
}

module.exports = function registerFarm(router, { wrap, fail }) {
  router.get('/farm', wrap(async (req, res) => {
    const filter = { user: req.user._id };
    let farm = await Farm.findOne(filter);
    if (!farm) {
      try { farm = await Farm.create(filter); }
      catch (error) {
        if (error.code !== 11000) throw error;
        farm = await Farm.findOne(filter);
      }
    }
    res.json(snapshot(farm));
  }));

  router.post('/farm', wrap(async (req, res) => {
    const { action, index, crop, version } = req.body || {};
    const farm = await Farm.findOne({ user: req.user._id });
    const stale = () => fail('Nông trại vừa thay đổi. Đã yêu cầu tải lại.', 409);
    if (!farm || farm.__v !== version) stale();
    const now = Date.now();
    const spend = amount => {
      if (farm.coins < amount) fail('Bạn chưa đủ xu.');
      farm.coins -= amount;
    };
    const valid = (i, list) => Number.isInteger(i) && i >= 0 && i < list.length;
    switch (action) {
      case 'plant': {
        if (!valid(index, farm.plots) || farm.plots[index].crop !== -1 || !valid(crop, crops)) fail('Ô đất hoặc hạt giống không hợp lệ.');
        const seed = crops[crop];
        if (seed.level > levelOf(farm.xp)) fail('Chưa mở khóa hạt giống này.');
        spend(seed.cost);
        farm.plots[index] = { crop, ready: now + seed.seconds*1000, watered: false };
        break;
      }
      case 'water':
      case 'harvest': {
        const plot = valid(index, farm.plots) && farm.plots[index];
        if (!plot || plot.crop < 0) fail('Ô đất chưa có cây.');
        if (action === 'water') {
          if (plot.watered || plot.ready <= now) fail('Cây này không cần tưới.');
          plot.watered = true;
          plot.ready = Math.max(now, plot.ready - crops[plot.crop].seconds*300);
        } else {
          if (plot.ready > now) fail('Cây chưa chín.');
          farm.stock[plot.crop]++;
          farm.xp += plot.crop + 1;
          farm.plots[index] = { crop: -1 };
        }
        break;
      }
      case 'sell':
        if (!valid(index, farm.stock) || !farm.stock[index]) fail('Kho đã hết mặt hàng này.');
        farm.coins += farm.stock[index] * (crops[index] || egg).price;
        farm.stock[index] = 0;
        break;
      case 'deliver': {
        const order = orderFor(farm);
        if (order.items.some(([i,n]) => farm.stock[i] < n)) fail('Chưa đủ nông sản để giao.');
        order.items.forEach(([i,n]) => { farm.stock[i] -= n; });
        farm.coins += order.reward;
        farm.xp += 3;
        farm.delivered++;
        break;
      }
      case 'expand':
        if (farm.plots.length >= 9) fail('Đã mở hết đất.');
        spend(landCost(farm.plots.length));
        farm.plots.push({ crop: -1 });
        break;
      case 'coop':
        if (farm.eggAt) fail('Bạn đã có chuồng gà.');
        spend(coopCost);
        farm.eggAt = now + egg.seconds*1000;
        break;
      case 'collect':
        if (!farm.eggAt || farm.eggAt > now) fail('Chưa có trứng.');
        farm.stock[crops.length]++;
        farm.eggAt = now + egg.seconds*1000;
        farm.xp++;
        break;
      default: fail('Thao tác không hợp lệ.');
    }
    try { await farm.save(); }
    catch (error) {
      if (error instanceof mongoose.Error.VersionError) stale();
      throw error;
    }
    res.json(snapshot(farm));
  }));
};
