export const size = 13;
const axes = [[1,0],[0,1],[1,1],[1,-1]];
const step = (i, x, y) => {
  const col = i % size + x, row = Math.floor(i / size) + y;
  return col < 0 || row < 0 || col >= size || row >= size ? -1 : row * size + col;
};

export function boardOf(moves) {
  const board = Array(size * size).fill('');
  moves.forEach((cell, i) => { board[cell] = i % 2 ? 'O' : 'X'; });
  return board;
}

export function winningLine(board, last) {
  if (!board[last]) return [];
  for (const [x,y] of axes) {
    const line = [last];
    for (const sign of [-1,1]) {
      for (let i = step(last,x*sign,y*sign); board[i] === board[last]; i = step(i,x*sign,y*sign)) line.push(i);
    }
    if (line.length >= 5) return line;
  }
  return [];
}

// Score every five-cell window through a candidate, including broken lines.
function strength(board, cell, mark) {
  let score = 0;
  for (const [x,y] of axes) {
    for (let start = -4; start <= 0; start++) {
      let count = 0;
      for (let d = start; d < start+5; d++) {
        const value = board[step(cell,d*x,d*y)];
        if (value === mark) count++;
        else if (value !== '') { count = -1; break; }
      }
      if (count === 4) return 1000000;
      if (count >= 0) score += [1,10,140,3200][count];
    }
  }
  return score;
}

function ranked(board, mark) {
  const choices = [];
  board.forEach((value, cell) => {
    if (value || !axes.some(([x,y]) => board[step(cell,x,y)] || board[step(cell,-x,-y)])) return;
    const attack = strength(board, cell, mark);
    const block = strength(board, cell, mark === 'O' ? 'X' : 'O');
    choices.push({ cell, attack, block, score: attack + block * 0.93 });
  });
  return choices.sort((a,b) => b.score - a.score);
}

export function computerMove(moves, difficulty, random = Math.random) {
  if (!moves.length) return Math.floor(size*size/2);
  const board = boardOf(moves);
  const options = ranked(board, 'O');
  if (!options.length) return null;
  if (difficulty === 'easy') return options[Math.floor(random()*options.length)].cell;
  const forced = options.find(o => o.attack >= 1000000) || options.find(o => o.block >= 1000000);
  if (forced) return forced.cell;
  if (difficulty === 'medium') return options[0].cell;

  // Search the strongest replies and prefer forks that cannot be blocked.
  let best = -Infinity, move = options[0].cell;
  for (const option of options.slice(0,10)) {
    board[option.cell] = 'O';
    let worst = Infinity;
    for (const reply of ranked(board, 'X').slice(0,6)) {
      board[reply.cell] = 'X';
      const next = ranked(board, 'O');
      const value = next.some(o => o.attack >= 1000000) ? 1000000
        : next.filter(o => o.block >= 1000000).length > 1 ? -1000000
        : Math.max(0, ...next.filter(o => o.block < 1000000).map(o => o.attack)) - reply.attack * 2;
      worst = Math.min(worst, value);
      board[reply.cell] = '';
      if (worst + option.score <= best) break;
    }
    board[option.cell] = '';
    if (worst + option.score > best) { best = worst + option.score; move = option.cell; }
  }
  return move;
}
