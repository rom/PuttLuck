// The looks of the eight worlds: light, sky, turf, borders, water and what
// drifts through the air. Plain data; scenery.js puts the big things around.

export const THEMES = {
  garden: { sky: ['#3f9be8', '#bfe6ff', '#fff3d6'], sun: '#fff0d2', sunI: 3.1, sunAt: [-0.55, 1, 0.5], hemi: ['#cfeaff', '#6fa04a', 0.59], fog: ['#cfeaf5', 26, 95], exposure: 1.0, ground: 'grass', g1: '#5fae3e', g2: '#86c952',
    turf: ['#37a044', '#45b650'], rough: '#3f7f2c', border: { kind: 'stone', color: '#d9c7a4', c2: '#b79d78' }, side: '#8a6a48', hazard: '#2f9fd8', drift: 'petals', clouds: 7, accent: '#ff5fa2' },
  pirate: { sky: ['#1f86dc', '#8fdcff', '#fff0c8'], sun: '#fff1cf', sunI: 3.3, sunAt: [0.6, 1, 0.45], hemi: ['#cdf1ff', '#d9bd7c', 0.59], fog: ['#bfe9f7', 30, 110], exposure: 1.0, ground: 'sand', g1: '#efd6a0', g2: '#dcbb7c', sea: '#1d8fc0',
    turf: ['#2f9c63', '#3bb274'], rough: '#5e8a35', border: { kind: 'planks', color: '#a56c3c', c2: '#6e4322' }, side: '#6f4a2c', hazard: '#1b8fc4', drift: 'gulls', clouds: 6, accent: '#ffc83a' },
  candy: { sky: ['#ff9fd2', '#ffd9ee', '#fff6da'], sun: '#fff0ea', sunI: 2.8, sunAt: [-0.5, 1, 0.55], hemi: ['#ffe4f4', '#ffc0dd', 0.65], fog: ['#ffdcef', 26, 95], exposure: 1.0, ground: 'frosting', g1: '#ffc3df', g2: '#ffe3f0',
    turf: ['#6fd8b2', '#8be6c4'], rough: '#c98a4e', border: { kind: 'candy', color: '#ffffff', c2: '#ee3355' }, side: '#8a4a24', hazard: '#ff5fb0', drift: 'sprinkles', clouds: 6, cloud: '#ffe8f6', accent: '#ff5fb0' },
  haunt: { sky: ['#0d0b2a', '#3a2a63', '#c0613c'], sun: '#a9b8ff', sunI: 1.9, sunAt: [-0.6, 0.9, -0.25], hemi: ['#6f6bd0', '#2c3a2c', 0.59], fog: ['#2f2752', 14, 62], exposure: 1.12, ground: 'grass', g1: '#33513e', g2: '#46694a', night: true, moon: true,
    turf: ['#3b7d5c', '#46906a'], rough: '#39552f', border: { kind: 'stone', color: '#7c7892', c2: '#56506e' }, side: '#3a3247', hazard: '#5fd04a', drift: 'fireflies', clouds: 3, cloud: '#4a3f78', accent: '#ff8a1f', lamps: '#ff9a3a' },
  frost: { sky: ['#1b4f9c', '#8fc8f2', '#ffe3cf'], sun: '#ffe6cf', sunI: 2.7, sunAt: [0.65, 0.62, 0.45], hemi: ['#d6ecff', '#b9d2ea', 0.62], fog: ['#cfe4f5', 22, 85], exposure: 0.95, ground: 'snow', g1: '#eef6ff', g2: '#cfe2f5', aurora: true,
    turf: ['#3f9f94', '#4cb3a6'], rough: '#e9f3fb', border: { kind: 'ice', color: '#bfe6ff', c2: '#ffffff' }, side: '#6d8fae', hazard: '#1f78b4', drift: 'snow', clouds: 4, accent: '#e23b3b' },
  dino: { sky: ['#5a2440', '#e8703a', '#ffd487'], sun: '#ffd9a4', sunI: 3.0, sunAt: [0.55, 0.85, 0.5], hemi: ['#ffd2a8', '#7d5a34', 0.56], fog: ['#eba066', 24, 90], exposure: 1.0, ground: 'dirt', g1: '#b3723f', g2: '#8c5a34',
    turf: ['#5e9e34', '#70b43f'], rough: '#6f7a2c', border: { kind: 'bone', color: '#f0e3c4', c2: '#c9b48a' }, side: '#6b4028', hazard: '#ff5a1f', drift: 'embers', clouds: 5, cloud: '#ffc39a', accent: '#ff7a2a' },
  space: { sky: ['#05040f', '#120d30', '#241650'], sun: '#ffffff', sunI: 3.2, sunAt: [-0.6, 0.85, 0.5], hemi: ['#8f9bff', '#4a3f6a', 0.50], fog: ['#0c0a22', 40, 160], exposure: 1.05, ground: 'moon', g1: '#a9a6b8', g2: '#87839c', night: true, stars: true, earth: true,
    turf: ['#5b57b8', '#6a66cf'], rough: '#6c6880', border: { kind: 'metal', color: '#cdd6ea', c2: '#39e0ff' }, side: '#4a4a66', hazard: '#7a3cff', drift: 'dust', clouds: 0, accent: '#39e0ff' },
  casino: { sky: ['#0a0620', '#2b0f4e', '#7c1f66'], sun: '#ffd9f2', sunI: 2.0, sunAt: [0.5, 1, 0.5], hemi: ['#a78cff', '#5a1f4a', 0.65], fog: ['#2a1148', 24, 90], exposure: 1.1, ground: 'carpet', g1: '#7a1238', g2: '#c99a2e', night: true, stars: true,
    turf: ['#13804f', '#17925b'], rough: '#0d5a38', border: { kind: 'neon', color: '#4a1a24', c2: '#ffcf3a' }, side: '#3a1020', hazard: '#c02cff', drift: 'glitter', clouds: 0, accent: '#ffcf3a', lamps: '#ff4fd0' },
};
export const theme = (id) => THEMES[id] || THEMES.garden;
