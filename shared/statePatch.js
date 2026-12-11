// Battle step compression: send only what changed between board snapshots.
//
// Every battle step the server sends carries a snapshot of both boards
// (`step.state`, ~35 KB). Consecutive snapshots differ in a handful of
// values, so after the first step of a round the server sends a patch
// against the previous snapshot instead, and the client rebuilds the full
// snapshot before anything else sees the step.
//
// Wire format of a step:
//   full:    { ...action, snapId, state }
//   patched: { ...action, snapId, statePatch: { base, ops } }
// `base` is the snapId the patch applies to. Each op is [path] (delete),
// [path, value] (set) or [path, keys, 'order'] (put the object's keys in this
// order); `path` is an array of object keys / array indexes. Rebuilt
// snapshots match the server's byte for byte, key order included.
// A client that does not hold `base` (it missed a step or joined mid-round)
// asks the server for the latest snapshot and resumes from there.

// Copies a value for sending, replacing circular references with null
// (effects point back at the hero that applied them). Moved here from
// server/server.js unchanged so the server and tests share it.
export const cloneForWire = (value) => {
  const seen = new WeakMap();
  const stack = new WeakSet();

  const clone = (val) => {
    if (val === null || typeof val !== 'object') return val;
    if (stack.has(val)) return null; // break cycles only
    if (seen.has(val)) return seen.get(val);

    const out = Array.isArray(val) ? [] : {};
    seen.set(val, out);
    stack.add(val);
    if (Array.isArray(val)) {
      for (let i = 0; i < val.length; i += 1) {
        out[i] = clone(val[i]);
      }
    } else {
      Object.keys(val).forEach((key) => {
        out[key] = clone(val[key]);
      });
    }
    stack.delete(val);
    return out;
  };

  return clone(value);
};

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// Snapshots must be compared exactly as the receiver will see them: socket.io
// sends JSON, which drops undefined values and functions and turns NaN into null.
export const toWireJson = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

const deepCopy = (value) => {
  if (value === null || typeof value !== 'object') return value;
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
};

const diffInto = (a, b, path, ops) => {
  if (a === b) return;
  const aArr = Array.isArray(a);
  const bArr = Array.isArray(b);
  if (aArr && bArr) {
    // Length changes (an effect added or removed) replace the whole array:
    // simpler than index shuffling, and these arrays are small.
    if (a.length !== b.length) { ops.push([path, b]); return; }
    for (let i = 0; i < b.length; i += 1) diffInto(a[i], b[i], path.concat(i), ops);
    return;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    for (const key of aKeys) {
      if (!hasOwn(b, key)) ops.push([path.concat(key)]);
    }
    for (const key of Object.keys(b)) {
      if (!hasOwn(a, key)) ops.push([path.concat(key), b[key]]);
      else diffInto(a[key], b[key], path.concat(key), ops);
    }
    // Deleting keys and appending new ones yields a's surviving keys followed
    // by b's new keys; if b's order differs from that, say so explicitly.
    const resulting = aKeys.filter((key) => hasOwn(b, key)).concat(bKeys.filter((key) => !hasOwn(a, key)));
    if (resulting.some((key, i) => key !== bKeys[i])) ops.push([path, bKeys, 'order']);
    return;
  }
  ops.push([path, b]);
};

// Ops that turn `prev` into `next`. Both must be JSON-shaped (see toWireJson).
export const diffState = (prev, next) => {
  const ops = [];
  diffInto(prev, next, [], ops);
  return ops;
};

const setKey = (node, key, value) => {
  if (key === '__proto__') {
    Object.defineProperty(node, key, { value, writable: true, enumerable: true, configurable: true });
  } else {
    node[key] = value;
  }
};

// Applies ops to `root` in place and returns the result (a new root if an op
// replaces it). Throws if a path does not exist, which means `root` is not
// the snapshot the patch was made against.
export const applyPatch = (root, ops) => {
  let out = root;
  for (const op of ops) {
    const path = op[0];
    if (op.length === 3 && op[2] === 'order') {
      let target = out;
      for (const key of path) {
        target = target != null && typeof target === 'object' && hasOwn(target, key) ? target[key] : undefined;
      }
      if (target === null || typeof target !== 'object') throw new Error('statePatch: missing order target');
      const keys = op[1];
      if (keys.length !== Object.keys(target).length || keys.some((key) => !hasOwn(target, key))) {
        throw new Error('statePatch: order keys do not match');
      }
      const values = keys.map((key) => target[key]);
      for (const key of keys) delete target[key];
      keys.forEach((key, i) => setKey(target, key, values[i]));
      continue;
    }
    const isDelete = op.length === 1;
    if (path.length === 0) {
      out = isDelete ? undefined : op[1];
      continue;
    }
    let node = out;
    for (let i = 0; i < path.length - 1; i += 1) {
      node = node == null ? undefined : (hasOwn(node, path[i]) ? node[path[i]] : undefined);
      if (node === null || typeof node !== 'object') {
        throw new Error(`statePatch: missing path ${path.slice(0, i + 1).join('.')}`);
      }
    }
    if (node === null || typeof node !== 'object') throw new Error('statePatch: missing patch target');
    const key = path[path.length - 1];
    if (isDelete) delete node[key];
    else setKey(node, key, op[1]);
  }
  return out;
};

// Server side, one per match. Call encode() for each step in send order.
export const createStepEncoder = () => {
  let lastId = 0;
  let last = null; // { snapId, state } of the last snapshot sent

  return {
    // `step` must already be safe to send (cycles removed). Pass full: true
    // for the first step of a round so a fresh client can start from it.
    encode(step, { full = false } = {}) {
      if (!step || typeof step !== 'object' || !hasOwn(step, 'state') || step.state == null) return step;
      const { state, ...action } = step;
      const wireState = toWireJson(state);
      const snapId = (lastId += 1);
      const prev = last;
      last = { snapId, state: wireState };
      if (!full && prev) {
        const ops = diffState(prev.state, wireState);
        // A patch bigger than the snapshot itself is pointless.
        if (JSON.stringify(ops).length < JSON.stringify(wireState).length) {
          return { ...action, snapId, statePatch: { base: prev.snapId, ops } };
        }
      }
      return { ...action, snapId, state: wireState };
    },
    // The latest snapshot sent, for a client that needs to resync.
    latest() {
      return last ? { snapId: last.snapId, state: last.state } : null;
    },
  };
};

// Client side, one per connection. decode() every incoming step, in order.
export const createStepDecoder = () => {
  let base = null; // private copy; never handed out, so UI code can't mutate it
  let baseId = null;

  const hold = (snapId, state) => {
    base = deepCopy(state);
    baseId = snapId;
  };

  return {
    // Returns { step, needsResync }. `step` has a full `state` whenever it can
    // be rebuilt; otherwise it is returned without one and needsResync is true.
    decode(step) {
      if (!step || typeof step !== 'object') return { step, needsResync: false };
      if (hasOwn(step, 'statePatch')) {
        const { statePatch, ...action } = step;
        if (base !== null && statePatch && statePatch.base === baseId) {
          try {
            base = applyPatch(base, statePatch.ops || []);
            baseId = step.snapId;
            return { step: { ...action, state: deepCopy(base) }, needsResync: false };
          } catch (e) {
            // Fall through: treat as out of sync.
          }
        }
        base = null;
        baseId = null;
        return { step: action, needsResync: true };
      }
      if (step.state != null && typeof step.snapId === 'number') hold(step.snapId, step.state);
      return { step, needsResync: false };
    },
    // Accepts the server's reply to a resync request.
    acceptSnapshot(snapshot) {
      if (!snapshot || typeof snapshot.snapId !== 'number' || snapshot.state == null) return;
      if (baseId !== null && snapshot.snapId < baseId) return;
      hold(snapshot.snapId, snapshot.state);
    },
  };
};

// One decoder per socket, kept outside React so remounts don't lose it.
const decodersBySocket = new WeakMap();
export const getStepDecoder = (socket) => {
  let decoder = decodersBySocket.get(socket);
  if (!decoder) {
    decoder = createStepDecoder();
    decodersBySocket.set(socket, decoder);
  }
  return decoder;
};
