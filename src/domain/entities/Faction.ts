export const Faction = {
  Raider: 'Raider',
  Wildlife: 'Wildlife',
  Neutral: 'Neutral',
} as const;
export type Faction = (typeof Faction)[keyof typeof Faction];

export const EnemyBehavior = {
  AirInterceptor: 'AirInterceptor',
  GroundCrawler: 'GroundCrawler',
  GiantWalker: 'GiantWalker',
} as const;
export type EnemyBehavior = (typeof EnemyBehavior)[keyof typeof EnemyBehavior];

export const GameState = {
  Menu: 'Menu',
  Playing: 'Playing',
  Paused: 'Paused',
  GameOver: 'GameOver',
} as const;
export type GameState = (typeof GameState)[keyof typeof GameState];
