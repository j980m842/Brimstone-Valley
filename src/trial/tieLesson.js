// Ties are explained the first time one really happens, not before. Starting
// Trial by Ice puts the lesson on hold for this player ('due'); the first tie
// after its 3v2, in that game or any later one, shows it once (BattlePhase).
import { bookMarks } from './boardMarks.js';

const KEY = 'bv-tie-lesson';
const read = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
const write = (v) => { try { localStorage.setItem(KEY, v); } catch (e) { /* ignore */ } };

export const setTieLessonDue = () => write('due');
export const isTieLessonDue = () => read() === 'due';
export const markTieLessonSeen = () => write('seen');

// `first` casts now, from board tile `token`; `second` is the one it was tied
// with. A tie means both stand on the same book-order number.
export const tieLessonSteps = (first, second, token) => {
  const marks = [...bookMarks('p1'), ...bookMarks('p2')];
  const spot = (marks.find((m) => m.token === token) || {}).text;
  return [
    { title: 'A tie', at: 'bottom', ring: false, marks, text: `${first} and ${second} have the same Energy. The lower number would cast first, but both stand on ${spot}.` },
    { title: 'The priority arrow', at: 'bottom', text: `So the arrow decides: ${first} goes first. Now the arrow swings to the other side for the next tie.` },
  ];
};
