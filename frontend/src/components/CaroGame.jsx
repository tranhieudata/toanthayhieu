import { useEffect, useRef, useState } from 'react';
import { FiCpu, FiUsers, FiWifi, FiRotateCcw, FiCornerUpLeft, FiX, FiCircle } from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useCommunity } from '../context/CommunityContext';
import { size, boardOf, winningLine, computerMove } from '../utils/caro';
import '../styles/caro.css';

const modes = [['cpu', FiCpu, 'Đấu máy'], ['local', FiUsers, 'Chung máy'], ['online', FiWifi, 'Trực tuyến']];
const levels = [['easy','Dễ'],['medium','Trung bình'],['hard','Khó']];
const endpoint = '/community/caro';

function Mark({ mark }) {
  return mark === 'X' ? <FiX className="caro-x" strokeWidth={3.4} /> : <FiCircle className="caro-o" strokeWidth={3} />;
}

export default function CaroGame({ inviter }) {
  const { user } = useAuth();
  const { friendships } = useCommunity();
  const [mode, setMode] = useState(inviter ? 'online' : 'cpu');
  const [level, setLevel] = useState('medium');
  const [history, setHistory] = useState({ cpu: [], local: [] });
  const [rooms, setRooms] = useState([]);
  const [selected, select] = useState('');
  const [peer, setPeer] = useState('');
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const version = useRef(0);
  const invitation = useRef(inviter);
  useEffect(() => {
    invitation.current = inviter;
    if (inviter) setMode('online');
  }, [inviter]);
  const online = mode === 'online';
  const cpu = mode === 'cpu';
  const room = rooms.find(r => r._id === selected);
  const side = room?.players.indexOf(user._id);
  const friends = friendships.friends;
  const nameOf = r => friends.find(f => f._id === r.players.find(p => p !== user._id))?.name || 'Bạn chơi';
  const incoming = rooms.filter(r => r.state === 'waiting' && r.players[1] === user._id);
  const moves = online ? room?.moves || [] : history[mode];
  const board = boardOf(moves);
  const last = moves.at(-1);
  const line = winningLine(board, last);
  const over = !!line.length || moves.length === board.length;
  const turn = moves.length % 2;
  const thinking = cpu && turn === 1 && !over;
  const locked = busy || over || thinking || (online && (room?.state !== 'playing' || side !== turn));
  const names = online ? room?.players.map(p => p === user._id ? 'Bạn' : nameOf(room)) || ['Bạn','Đối thủ']
    : cpu ? ['Bạn','Máy'] : ['Người chơi X','Người chơi O'];
  const status = online && !room ? 'Mời bạn hoặc chọn một ván'
    : online && room.state === 'waiting' ? side ? 'Bạn nhận được lời mời' : 'Đang chờ bạn nhận lời…'
    : line.length ? names[1-turn] + ' thắng!' : over ? 'Hòa!' : thinking ? 'Máy đang nghĩ…'
    : (cpu || online) && names[turn] === 'Bạn' ? 'Đến lượt bạn' : 'Lượt của ' + names[turn];

  useEffect(() => {
    if (!thinking) return;
    const timer = setTimeout(() => {
      const cell = computerMove(moves, level);
      if (cell !== null) setHistory(h => ({ ...h, cpu: [...moves, cell] }));
    }, 380);
    return () => clearTimeout(timer);
  }, [thinking, moves, level]);

  useEffect(() => {
    if (busy) return;
    let running = false;
    const token = ++version.current;
    async function sync() {
      if (running || document.hidden) return;
      running = true;
      try {
        const { data } = await api.get(endpoint);
        if (token !== version.current) return;
        setRooms(data);
        setOffline(false);
        if (invitation.current) {
          const invited = data.find(r => r.players.includes(invitation.current));
          invitation.current = null;
          if (invited) select(invited._id);
          else toast('Lời mời không còn hiệu lực.');
        } else if (selected && !data.some(r => r._id === selected)) {
          select('');
          toast('Ván đã đóng hoặc hết hạn.');
        }
      } catch {
        if (token === version.current) setOffline(true);
      } finally { running = false; }
    }
    sync();
    const timer = setInterval(sync, online ? 2300 : 15000);
    document.addEventListener('visibilitychange', sync);
    return () => { version.current++; clearInterval(timer); document.removeEventListener('visibilitychange', sync); };
  }, [online, selected, busy]);

  async function send(path, body) {
    if (busy) return;
    version.current++;
    setBusy(true);
    try {
      const { data } = await api.post(endpoint + '/' + path, body);
      setRooms(old => data ? [data, ...old.filter(r => r._id !== data._id)] : old.filter(r => r._id !== path));
      select(data?._id || '');
      setOffline(false);
    } catch (err) { toast.error(err.response?.data?.message || 'Không kết nối được với bàn cờ.'); }
    finally { setBusy(false); }
  }
  function changeMoves(next) { setHistory(h => ({ ...h, [mode]: next })); }
  function play(cell) {
    if (locked || board[cell]) return;
    if (online) send(selected, { action: 'move', cell, turn: moves.length });
    else changeMoves([...moves, cell]);
  }
  function leave() {
    if (room.state === 'playing' && !window.confirm('Kết thúc ván này cho cả hai người chơi?')) return;
    send(selected, { action: 'leave' });
  }
  return <section className="caro">
    <aside className="caro-menu">
      <div className="caro-title"><span><Mark mark="X"/><Mark mark="O"/></span><h2>Cờ caro</h2></div>
      <p>X đi trước. Xếp 5 quân liên tiếp theo hàng ngang, dọc hoặc chéo để thắng.</p>
      <h3>Chế độ chơi</h3>
      <div className="caro-modes">{modes.map(([key,Icon,label]) =>
        <button key={key} aria-pressed={mode === key} disabled={busy} onClick={() => setMode(key)}>
          <Icon/>{label}{key === 'online' && !!incoming.length && <b>{incoming.length}</b>}
        </button>)}</div>
      {cpu && <><h3>Độ khó</h3><div className="caro-levels">{levels.map(([key,label]) =>
        <button key={key} aria-pressed={level === key} onClick={() => setLevel(key)}>{label}</button>)}</div></>}
      {mode === 'local' && <p>Hai bạn lần lượt đánh X và O trên cùng thiết bị.</p>}
      {!online && <div className="caro-actions">
        <button disabled={!moves.length} onClick={() => changeMoves(moves.slice(0, cpu && !turn ? -2 : -1))}><FiCornerUpLeft/>Đi lại</button>
        <button className="primary" onClick={() => changeMoves([])}><FiRotateCcw/>Ván mới</button>
      </div>}
      {!online && !!incoming.length && <button onClick={() => { setMode('online'); select(incoming[0]._id); }}>Nhận lời mời từ {nameOf(incoming[0])} →</button>}
      {online && <>
        <h3>Chơi với bạn</h3>
        {offline && <p role="alert">Mất kết nối. Đang thử lại…</p>}
        {friends.length ? <div className="caro-actions">
          <select aria-label="Chọn bạn chơi" value={peer} onChange={e => setPeer(e.target.value)}>
            <option value="">Chọn bạn</option>
            {friends.map(f => <option key={f._id} value={f._id}>{f.name}</option>)}
          </select>
          <button className="primary" disabled={busy || !peer} onClick={() => {
            const existing = rooms.find(r => r.players.includes(peer));
            if (existing) select(existing._id);
            else send('invite/' + peer, {});
          }}>{peer && rooms.some(r => r.players.includes(peer)) ? 'Mở ván' : 'Mời chơi'}</button>
        </div> : <p>Hãy kết bạn trong Community để chơi trực tuyến.</p>}
        <div className="caro-rooms">{rooms.map(r => <button key={r._id} disabled={busy} aria-pressed={selected === r._id} onClick={() => select(r._id)}>
          {nameOf(r)} · {r.state === 'waiting' ? r.players[0] === user._id ? 'Đã mời' : 'Lời mời' : r.state === 'finished' ? 'Đã xong' : r.players[r.moves.length%2] === user._id ? 'Lượt bạn' : 'Đang chờ'}
        </button>)}</div>
        {room && <div className="caro-actions">
          {room.state === 'waiting' && side === 1 && <button className="primary" disabled={busy} onClick={() => send(selected,{ action:'accept' })}>Nhận lời</button>}
          <button disabled={busy} onClick={leave}>{room.state === 'waiting' ? side ? 'Từ chối' : 'Hủy lời mời' : room.state === 'finished' ? 'Đóng ván' : 'Rời ván'}</button>
        </div>}
      </>}
    </aside>
    <div className="caro-table">
      <div className="caro-players">{names.map((name,i) => <span key={i} className={!over && turn === i ? 'current' : ''}><Mark mark={i ? 'O' : 'X'}/>{name}</span>)}</div>
      <div className="caro-board" style={{ gridTemplateColumns: 'repeat(' + size + ', 1fr)' }} aria-label="Bàn cờ caro">
        {board.map((mark,i) => <button key={i} disabled={locked || !!mark}
          aria-label={`Hàng ${Math.floor(i/size)+1}, cột ${i%size+1}, ${mark || 'trống'}`}
          className={line.includes(i) ? 'winning' : last === i ? 'last' : ''} onClick={() => play(i)}>
          {mark && <Mark mark={mark}/>}
        </button>)}
      </div>
      <div className="caro-status"><strong role="status">{status}</strong><small>{moves.length} nước</small></div>
    </div>
  </section>;
}
