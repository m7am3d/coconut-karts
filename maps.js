// which file builds which map; loaded only when it is chosen
export const BUILD = {
  island: () => import('./island.js').then(m => m.makeIsland),
  frost: () => import('./frost.js').then(m => m.makeFrost),
  neon: () => import('./neon.js').then(m => m.makeNeon),
  canyon: () => import('./canyon.js').then(m => m.makeCanyon),
  moon: () => import('./moon.js').then(m => m.makeMoon),
};
