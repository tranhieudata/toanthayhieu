import { useCallback, useEffect, useRef, useState } from 'react';
import { FiLock, FiPlus, FiDroplet, FiPackage, FiTruck, FiSun, FiRefreshCw } from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { FarmSky, Produce } from './FarmArt';
import '../styles/farm.css';

const path = '/community/farm';
function duration(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return s < 60 ? s + 's' : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

export default function FarmGame() {
  const [farm, setFarm] = useState(null);
  const [seed, setSeed] = useState(0);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const offset = useRef(0);
  const request = useRef(0);
  const saving = useRef(false);

  const sync = useCallback(async body => {
    if (saving.current) return;
    const token = ++request.current;
    saving.current = !!body;
    setBusy(!!body);
    try {
      const { data } = body ? await api.post(path, body) : await api.get(path);
      if (request.current !== token) return;
      offset.current = data.now - Date.now();
      setNow(data.now);
      setFarm(data);
      setError('');
      return data;
    } catch (err) {
      if (request.current !== token) return;
      const message = err.response?.data?.message || 'Không thể kết nối với nông trại.';
      if (body) toast.error(message);
      else setError(message);
      if (body && (err.response?.status === 409 || !err.response)) {
        saving.current = false;
        await sync();
      }
    } finally {
      if (request.current === token) { saving.current = false; setBusy(false); }
    }
  }, []);

  useEffect(() => {
    sync();
    const tick = setInterval(() => setNow(Date.now() + offset.current), 1000);
    const refresh = () => { if (!document.hidden) sync(); };
    document.addEventListener('visibilitychange', refresh);
    return () => { request.current++; clearInterval(tick); document.removeEventListener('visibilitychange', refresh); };
  }, [sync]);

  async function act(action, index) {
    const next = await sync({ action, index, crop: seed, version: farm.version });
    if (!next) return;
    if (next.level > farm.level) toast.success('Đã lên cấp ' + next.level + '!');
    if (next.coins > farm.coins) toast.success('+' + (next.coins - farm.coins) + ' xu');
    else if (action === 'harvest') toast.success('+1 ' + farm.crops[farm.plots[index].crop].name + ' vào kho');
    else if (action === 'collect') toast.success('+1 trứng gà vào kho');
    else if (action === 'water') toast.success('Đã tưới, cây sẽ chín sớm hơn!');
  }

  if (error) return <div className="community-panel" role="alert">{error} <button onClick={() => sync()}>Thử lại</button></div>;
  if (!farm) return <p role="status">Đang mở nông trại…</p>;
  const { crops, coins, stock, plots, level, xp, order, eggAt, egg, coopCost, landCost } = farm;
  const goods = [...crops, egg];
  const canDeliver = order.items.every(([i,n]) => stock[i] >= n);
  const ready = plots.filter(p => p && p.ready <= now).length;

  function plotButton(_, i) {
    const plot = plots[i];
    const locked = i >= plots.length;
    const crop = crops[plot?.crop ?? seed];
    const ripe = plot && plot.ready <= now;
    const water = plot && !ripe && !plot.watered;
    const action = !plot ? 'plant' : ripe ? 'harvest' : 'water';
    const wait = plot && duration((plot.ready - now) / 1000);
    const label = locked ? 'Chưa mở' : !plot ? 'Gieo ' + crop.name : ripe ? 'Thu hoạch ' + crop.name
      : (water ? 'Tưới ' : '') + crop.name + ' · ' + wait;
    return <button key={i} aria-label={`Ô ${i+1}: ${label}`} title={label}
      className={`farm-plot ${locked ? 'closed' : ripe ? 'ripe' : ''}`}
      disabled={busy || locked || (plot ? !ripe && !water : crop.cost > coins)}
      onClick={() => act(action, i)}>
      {locked ? <FiLock/> : !plot ? <><FiPlus/><small>Gieo</small></> : <>
        <Produce kind={plot.crop} sprout={!ripe && plot.ready - now > crop.seconds * 350}/>
        <small>{ripe ? 'Thu hoạch' : <>{water && <FiDroplet/>}{wait}</>}</small>
      </>}
    </button>;
  }

  return <section className="farm-game" aria-busy={busy}>
    <header className="farm-header">
      <h2><FiSun/> Nông trại</h2>
      <span className="farm-level">Cấp {level}<progress max="10" value={xp%10}/>{xp%10}/10 XP</span>
      <strong className="farm-money">{coins} xu</strong>
      <button onClick={() => sync()} disabled={busy} aria-label="Tải lại nông trại"><FiRefreshCw/></button>
    </header>
    <div className="farm-layout">
      <div className="farm-field">
        <FarmSky coop={!!eggAt}/>
        <div className="farm-plots">{Array.from({length:9},plotButton)}</div>
        <div className="farm-land">
          <b>{plots.length}/9 ô đất</b>
          {plots.length < 9 && <button disabled={busy || coins < landCost} onClick={() => act('expand')}>Mở thêm 1 ô · {landCost} xu</button>}
        </div>
      </div>
      <div className="farm-tools">
        <section className="farm-box">
          <h3>Chọn hạt giống</h3>
          <div className="farm-seeds">{crops.map((c,i) => <button key={i} disabled={level<c.level}
            aria-pressed={seed===i} onClick={() => setSeed(i)}>
            <Produce kind={i}/><b>{c.name}</b>
            <small>{level<c.level ? 'Mở ở cấp ' + c.level : (c.cost ? c.cost + ' xu' : 'Miễn phí') + ' · ' + duration(c.seconds)}</small>
          </button>)}</div>
          <p role="status">{ready ? `Có ${ready} ô đã chín. Chạm để thu hoạch vào kho.` : crops[seed].cost > coins ? 'Chưa đủ xu. Bạn có thể gieo cà rốt miễn phí.' : `Chạm ô trống để gieo ${crops[seed].name.toLowerCase()}. Bán được ${crops[seed].price} xu mỗi quả.`}</p>
          <p><FiDroplet/> Chạm cây có giọt nước để giảm 30% thời gian trồng, mỗi cây một lần.</p>
        </section>
        <section className="farm-box">
          <h3><FiTruck/> Đơn hàng #{farm.delivered+1}</h3>
          <div className="farm-order">{order.items.map(([i,n]) => <span key={i}><Produce kind={i}/>{crops[i].name} <b>{stock[i]}/{n}</b></span>)}</div>
          <button className="farm-cta" disabled={busy || !canDeliver} onClick={() => act('deliver')}>Giao hàng · +{order.reward} xu · +3 XP</button>
        </section>
      </div>
    </div>
    <div className="farm-layout">
      <section className="farm-box">
        <h3><FiPackage/> Kho nông sản</h3>
        {!stock.some(Boolean) && <p>Kho còn trống. Thu hoạch để bán lấy xu hoặc giữ lại giao đơn hàng với giá cao hơn.</p>}
        {stock.map((n,i) => n > 0 && <div className="farm-stock" key={i}>
          <Produce kind={i}/><b>{goods[i].name} × {n}</b>
          <button disabled={busy} onClick={() => act('sell',i)}>Bán hết · {n*goods[i].price} xu</button>
        </div>)}
      </section>
      <section className="farm-box">
        <h3><Produce kind={4}/> Chuồng gà</h3>
        <p>Gà đẻ một trứng sau mỗi 5 phút. Nhặt trứng để bắt đầu lượt tiếp theo. Mỗi trứng bán được {egg.price} xu.</p>
        <button className="farm-cta" disabled={busy || (eggAt ? now < eggAt : coins < coopCost)}
          onClick={() => act(eggAt ? 'collect' : 'coop')}>{!eggAt ? 'Xây chuồng · ' + coopCost + ' xu' : eggAt > now ? 'Còn ' + duration((eggAt-now)/1000) : 'Nhặt trứng · +1 XP'}</button>
      </section>
    </div>
    <p>Tiến trình tự lưu. Cây vẫn lớn khi bạn rời trang. Xu nông trại được tính riêng với năng lượng học tập.</p>
  </section>;
}
