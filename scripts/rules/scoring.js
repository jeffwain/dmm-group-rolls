/** Rows here are `{ total, dc, override }`. Null means we can't tell yet. */

/** The GM's mark beats the DC. */
export function outcome({ total, dc, override }) {
  if (override === 'success') return true;
  if (override === 'fail') return false;
  if (total == null || dc == null) return null;
  return total >= dc;
}

/** Passing is worth 1, plus 1 for each full `step` over the DC. */
export function margin(total, dc, step) {
  if (total == null || dc == null || total < dc) return 0;
  return 1 + Math.floor((total - dc) / Math.max(1, step));
}

export function rowSuccesses(row, { score, step }) {
  if (!outcome(row)) return 0;
  if (score !== 'points') return 1;
  // The GM can pass a roll that's under the DC, which still counts once.
  return Math.max(1, margin(row.total, row.dc, step));
}

export function groupResult(rows, { need, score, step }) {
  const value = rows.reduce((sum, row) => sum + rowSuccesses(row, { score, step }), 0);
  const pending = !rows.length || rows.some(row => outcome(row) == null);
  let passed = null;
  if (value >= need) passed = true;
  else if (!pending) passed = false;
  return { value, need, passed, pending };
}

/** With a DC, only the amount over it counts toward a contest total. */
const contestPoints = ({ total, dc }) => (dc == null ? (total ?? 0) : Math.max(0, (total ?? 0) - dc));

/** `winner` is 0, 1, 'tie', 'none' if nobody beat the DC, or null while we're waiting. */
export function contestResult(sides, compare = 'total') {
  const bySuccesses = compare === 'successes';
  const values = sides.map(rows => (bySuccesses
    ? rows.filter(row => outcome(row)).length
    : rows.reduce((sum, row) => sum + contestPoints(row), 0)));

  const isMissing = row => row.total == null || (bySuccesses && outcome(row) == null);
  const pending = sides.some(rows => !rows.length || rows.some(isMissing));
  if (pending) return { values, winner: null, pending };

  const hasDc = sides.flat().some(row => row.dc != null);
  if (hasDc && values.every(value => value === 0)) return { values, winner: 'none', pending };
  if (values[0] === values[1]) return { values, winner: 'tie', pending };
  return { values, winner: values[0] > values[1] ? 0 : 1, pending };
}
