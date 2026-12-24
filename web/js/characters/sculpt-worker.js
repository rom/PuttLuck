import { modelData } from '../render3d/models.js';
import { byId } from './cast.js';
import { sculptData } from './rig.js';

self.onmessage = (e) => {
  const { id, who, model, quality } = e.data;
  try {
    const data = model ? modelData(model) : sculptData(byId[who], quality), move = [];
    for (const m of data.parts) for (const k of Object.keys(m.g)) move.push(m.g[k].buffer);
    if (data.depth) move.push(data.depth.buffer);
    self.postMessage({ id, data }, move);
  } catch (err) { self.postMessage({ id, error: String(err) }); }
};
