import test from 'node:test';
import assert from 'node:assert/strict';
import { boardOf, winningLine, size, computerMove } from '../src/utils/caro.js';

test('five or more wins along each axis without wrapping at the edges', () => {
  for (const delta of [1,size,size-1,size+1]) {
    const board = boardOf([]);
    for (let i = 0; i < 6; i++) board[6+i*delta] = 'X';
    assert.equal(winningLine(board,6+2*delta).length,6);
  }
  const board = boardOf([]);
  board.fill('O',size-2,size+3);
  assert.deepEqual(winningLine(board,size),[]);
});

test('medium and hard win first and block immediate threats, including gaps', () => {
  for (const level of ['medium','hard']) {
    assert.equal(computerMove([0,26,1,27,3,28,4],level),2);
    assert.equal(computerMove([0,26,1,27,3,28,4,29,90],level),30);
  }
});

test('all three levels return legal moves without mutating the game', () => {
  const moves = Object.freeze([84,85,71,70,56]);
  for (const level of ['easy','medium','hard']) {
    const cell = computerMove(moves,level);
    assert.ok(Number.isInteger(cell) && cell >= 0 && cell < size*size && !moves.includes(cell));
  }
});
