export const PoiKind = {
  City: 'City',
  FallenStarship: 'FallenStarship',
} as const;
export type PoiKind = (typeof PoiKind)[keyof typeof PoiKind];

export interface WorldPoi {
  readonly id: string;
  readonly name: string;
  readonly kind: PoiKind;
  readonly x: number;
  readonly z: number;
  readonly flatRadius: number;
  readonly blendRadius: number;
  readonly targetElevation: number;
}

const DEFAULT_POIS: readonly WorldPoi[] = [
  {
    id: 'poi-mos-dune',
    name: 'Mos Dune Outpost',
    kind: PoiKind.City,
    x: 260,
    z: -1100,
    flatRadius: 110,
    blendRadius: 195,
    targetElevation: 6,
  },
  {
    id: 'poi-dreadnought-hulk',
    name: 'Dreadnought Hulk',
    kind: PoiKind.FallenStarship,
    x: -640,
    z: -2650,
    flatRadius: 145,
    blendRadius: 245,
    targetElevation: 4,
  },
  {
    id: 'poi-sunken-citadel',
    name: 'Sunken Citadel',
    kind: PoiKind.City,
    x: 880,
    z: -4250,
    flatRadius: 130,
    blendRadius: 225,
    targetElevation: 8,
  },
];

/**
 * Deterministic registry of Phase-2 POI zones flattened directly inside the terrain height field.
 */
export class WorldPoiRegistry {
  private readonly pois: readonly WorldPoi[];

  constructor(pois: readonly WorldPoi[] = DEFAULT_POIS) {
    this.pois = pois;
  }

  public getAll(): readonly WorldPoi[] {
    return this.pois;
  }
}
