import type { Vec3 } from '../core/types.js';
import type { ModelMaterialKey, NexusModelBuilder } from '../modeling/types.js';
import type {
  EnvironmentDoorAnchor,
  EnvironmentShellInfo,
  EnvironmentTheme,
  InteriorPreset,
  ResolvedEnvironmentBuild,
} from './types.js';

type WallName = 'back' | 'front' | 'left' | 'right';

interface WallFrame {
  readonly name: WallName;
  readonly center: Vec3;
  readonly rotationY: number;
  readonly inward: Vec3;
  readonly length: number;
  readonly originU: number;
  readonly uAxis: Vec3;
}

interface Opening {
  readonly u: number;
  readonly width: number;
  readonly height: number;
}

const WALL_THICKNESS = 0.12;
const WAINSCOT_TOP = 1.02;

/** Visual and material themes for each interior preset. */
export const ENVIRONMENT_THEMES: Record<InteriorPreset, EnvironmentTheme> = {
  room: {
    wall: 'stone',
    lowerPanel: 'wood',
    upperPanel: 'stone',
    floorA: 'wood',
    floorB: 'wood',
    trim: 'wood',
    ceiling: 'stone',
    accent: 'accent',
    lightColor: '#ffe6c4',
    lightIntensity: 16,
    tileSize: 1.2,
    panelWidth: 1.15,
    ceilingRows: 2,
    ceilingColumns: 2,
    pipework: false,
  },
  laboratory: {
    wall: 'stone',
    lowerPanel: 'plastic',
    upperPanel: 'plastic',
    floorA: 'stone',
    floorB: 'plastic',
    trim: 'dark',
    ceiling: 'plastic',
    accent: 'emissive',
    lightColor: '#e8f6ff',
    lightIntensity: 22,
    tileSize: 0.95,
    panelWidth: 1.0,
    ceilingRows: 2,
    ceilingColumns: 3,
    pipework: true,
  },
  industrial: {
    wall: 'stone',
    lowerPanel: 'metal',
    upperPanel: 'metal',
    floorA: 'stone',
    floorB: 'dark',
    trim: 'dark',
    ceiling: 'dark',
    accent: 'accent',
    lightColor: '#ffd9a8',
    lightIntensity: 26,
    tileSize: 1.6,
    panelWidth: 1.8,
    ceilingRows: 3,
    ceilingColumns: 3,
    pipework: true,
  },
  corridor: {
    wall: 'stone',
    lowerPanel: 'metal',
    upperPanel: 'plastic',
    floorA: 'stone',
    floorB: 'dark',
    trim: 'dark',
    ceiling: 'dark',
    accent: 'emissive',
    lightColor: '#d8ecff',
    lightIntensity: 14,
    tileSize: 1.1,
    panelWidth: 1.2,
    ceilingRows: 5,
    ceilingColumns: 1,
    pipework: true,
  },
  office: {
    wall: 'plastic',
    lowerPanel: 'wood',
    upperPanel: 'plastic',
    floorA: 'wood',
    floorB: 'stone',
    trim: 'dark',
    ceiling: 'plastic',
    accent: 'accent',
    lightColor: '#fff0dc',
    lightIntensity: 20,
    tileSize: 0.9,
    panelWidth: 1.1,
    ceilingRows: 2,
    ceilingColumns: 2,
    pipework: false,
  },
  'server-room': {
    wall: 'metal',
    lowerPanel: 'metal',
    upperPanel: 'dark',
    floorA: 'dark',
    floorB: 'metal',
    trim: 'dark',
    ceiling: 'dark',
    accent: 'emissive',
    lightColor: '#bfe4ff',
    lightIntensity: 18,
    tileSize: 0.8,
    panelWidth: 1.0,
    ceilingRows: 3,
    ceilingColumns: 2,
    pipework: true,
  },
  underground: {
    wall: 'stone',
    lowerPanel: 'stone',
    upperPanel: 'stone',
    floorA: 'stone',
    floorB: 'dark',
    trim: 'dark',
    ceiling: 'stone',
    accent: 'rust',
    lightColor: '#ffbd7a',
    lightIntensity: 15,
    tileSize: 1.4,
    panelWidth: 1.5,
    ceilingRows: 3,
    ceilingColumns: 2,
    pipework: true,
  },
  medical: {
    wall: 'plastic',
    lowerPanel: 'plastic',
    upperPanel: 'stone',
    floorA: 'stone',
    floorB: 'plastic',
    trim: 'dark',
    ceiling: 'plastic',
    accent: 'emissive',
    lightColor: '#e6f8ff',
    lightIntensity: 24,
    tileSize: 0.85,
    panelWidth: 1.0,
    ceilingRows: 2,
    ceilingColumns: 3,
    pipework: true,
  },
};

function wallFrame(wall: WallName, width: number, depth: number): WallFrame {
  switch (wall) {
    case 'back':
      return {
        name: 'back',
        center: [0, 0, -depth / 2 + WALL_THICKNESS / 2],
        rotationY: 0,
        inward: [0, 0, 1],
        length: width,
        originU: 0,
        uAxis: [1, 0, 0],
      };
    case 'front':
      return {
        name: 'front',
        center: [0, 0, depth / 2 - WALL_THICKNESS / 2],
        rotationY: 180,
        inward: [0, 0, -1],
        length: width,
        originU: 0,
        uAxis: [1, 0, 0],
      };
    case 'left':
      return {
        name: 'left',
        center: [-width / 2 + WALL_THICKNESS / 2, 0, 0],
        rotationY: 90,
        inward: [1, 0, 0],
        length: depth,
        originU: 0,
        uAxis: [0, 0, 1],
      };
    case 'right':
      return {
        name: 'right',
        center: [width / 2 - WALL_THICKNESS / 2, 0, 0],
        rotationY: -90,
        inward: [-1, 0, 0],
        length: depth,
        originU: 0,
        uAxis: [0, 0, 1],
      };
  }
}

/** Maps wall-local horizontal coordinate and height to environment-local space. */
function wallPoint(frame: WallFrame, u: number, y: number, offset: number, originU: number): Vec3 {
  return [
    frame.center[0] + frame.uAxis[0] * (u - originU) + frame.inward[0] * offset,
    y,
    frame.center[2] + frame.uAxis[2] * (u - originU) + frame.inward[2] * offset,
  ];
}

function addBox(
  builder: NexusModelBuilder,
  size: Vec3,
  position: Vec3,
  material: ModelMaterialKey,
  rotationY = 0,
  bevel = 0.008,
): void {
  builder.add({
    shape: 'box',
    width: size[0],
    height: size[1],
    depth: size[2],
    bevel,
    bevelSegments: 1,
    material,
    position,
    ...(rotationY !== 0 ? { rotation: [0, rotationY, 0] } : {}),
  });
}

/** Builds modular walls, floor, ceiling, fixtures, and pipes for an interior. */
export function buildEnvironmentShell(
  builder: NexusModelBuilder,
  preset: InteriorPreset,
  options: ResolvedEnvironmentBuild,
): EnvironmentShellInfo {
  const { width: w, height: h, depth: d, detail, seed } = options;
  const theme = ENVIRONMENT_THEMES[preset];
  const isCorridor = preset === 'corridor';
  const wallFrames: WallFrame[] = (
    ['back', 'front', 'left', 'right'] as WallName[]
  ).map((wall) => wallFrame(wall, w, d));

  // Floor slab and tiled surface.
  addBox(builder, [w, 0.12, d], [0, -0.06, 0], 'dark', 0, 0.01);
  const innerW = w - WALL_THICKNESS * 2 - 0.02;
  const innerD = d - WALL_THICKNESS * 2 - 0.02;
  const cols = Math.max(2, Math.min(14, Math.round(innerW / (theme.tileSize * 0.85))));
  const rows = Math.max(2, Math.min(16, Math.round(innerD / (theme.tileSize * 0.85))));
  const tileW = innerW / cols;
  const tileD = innerD / rows;
  const gap = 0.006;
  let floorTiles = 0;
  for (let col = 0; col < cols; col += 1) {
    for (let row = 0; row < rows; row += 1) {
      const x = -innerW / 2 + tileW * (col + 0.5);
      const z = -innerD / 2 + tileD * (row + 0.5);
      const alt = (col + row + (seed % 2)) % 2 === 0;
      let material: ModelMaterialKey;
      if (theme.floorA === theme.floorB) {
        material = theme.floorA;
      } else if (preset === 'medical' && alt) {
        material = 'plastic';
      } else {
        material = alt ? theme.floorA : theme.floorB;
      }
      builder.add({
        shape: 'box',
        width: Math.max(0.1, tileW - gap),
        height: 0.014,
        depth: Math.max(0.1, tileD - gap),
        bevel: 0.004,
        bevelSegments: 1,
        material,
        position: [x, 0.007, z],
      });
      floorTiles += 1;
    }
  }

  // Ceiling slab, coffers, and structural beams.
  addBox(builder, [w, 0.12, d], [0, h + 0.06, 0], theme.ceiling, 0, 0.008);
  const beamCount = Math.max(2, Math.round(d / (isCorridor ? 3.2 : 2.8)));
  for (let index = 1; index < beamCount; index += 1) {
    const z = -d / 2 + (index / beamCount) * d;
    addBox(builder, [innerW + 0.04, 0.16, 0.13], [0, h - 0.08, z], theme.trim, 0, 0.012);
  }
  if (!isCorridor) {
    addBox(builder, [0.13, 0.13, innerD], [0, h - 0.065, 0], theme.trim, 0, 0.012);
  }

  // Wall openings for doors.
  const openings: Record<WallName, Opening[]> = { back: [], front: [], left: [], right: [] };
  const doorAnchors: EnvironmentDoorAnchor[] = [];
  const addDoor = (wall: WallName, u: number, variant: 'panel' | 'fire-exit', scale = 1): void => {
    const frame = wallFrames.find((entry) => entry.name === wall) as WallFrame;
    openings[wall].push({ u, width: 1.15 * scale, height: 2.16 });
    const point = wallPoint(frame, u, 0, WALL_THICKNESS + 0.035, 0);
    doorAnchors.push({
      variant,
      position: [point[0], 0, point[2]],
      rotationY: frame.rotationY,
      ...(scale !== 1 ? { scale } : {}),
    });
  };
  if (isCorridor) {
    addDoor('left', -d * 0.2, 'fire-exit');
    addDoor('right', d * 0.16, 'panel');
    addDoor('back', 0, 'fire-exit');
  } else if (preset === 'room' || preset === 'office') {
    addDoor('back', 0, 'panel');
  } else if (preset === 'laboratory') {
    addDoor('back', -w / 2 + 0.8, 'panel');
  } else if (preset === 'medical') {
    addDoor('back', -w / 2 + 0.85, 'panel');
  } else if (preset === 'industrial') {
    addDoor('back', w * 0.3, 'fire-exit');
  } else if (preset === 'server-room') {
    addDoor('back', -w / 2 + 0.72, 'fire-exit');
  } else if (preset === 'underground') {
    addDoor('back', w * 0.16, 'fire-exit');
  }

  let panels = 0;
  for (const frame of wallFrames) {
    // Base wall slab.
    builder.add({
      shape: 'box',
      width: frame.length,
      height: h,
      depth: WALL_THICKNESS,
      bevel: 0.006,
      bevelSegments: 1,
      material: theme.wall,
      position: [frame.center[0], h / 2, frame.center[2]],
      rotation: [0, frame.rotationY, 0],
    });
    const wallOpenings = openings[frame.name];
    const bayTarget = theme.panelWidth;
    const bayCount = Math.max(1, Math.round(frame.length / bayTarget));
    const bayW = frame.length / bayCount;
    const usableW = bayW - 0.08;
    const lowerH = WAINSCOT_TOP - 0.16;
    const upperBottom = WAINSCOT_TOP + 0.05;
    const upperTop = h - 0.27;
    const upperH = upperTop - upperBottom;
    const panelThickness = 0.034;
    for (let bay = 0; bay < bayCount; bay += 1) {
      const bayCenter = -frame.length / 2 + bayW * (bay + 0.5);
      const opening = wallOpenings.find((entry) => Math.abs(bayCenter - entry.u) < (bayW + entry.width) / 2 - 0.04);
      const lowerBlocked = opening !== undefined && opening.height > 0.2;
      const upperBlocked = opening !== undefined && opening.height > upperBottom + 0.1;
      const panelOffset = WALL_THICKNESS / 2 + panelThickness / 2 + 0.002;
      if (!lowerBlocked) {
        const fasten = panelThickness > 0 && (bay + (seed % 3)) % 2 === 0;
        builder.panel({
          center: wallPoint(frame, bayCenter, 0.16 + lowerH / 2, panelOffset, 0),
          size: [usableW, lowerH, panelThickness],
          rotation: [0, frame.rotationY, 0],
          bevel: 0.009,
          inset: true,
          fasteners: fasten,
          material: theme.lowerPanel,
        });
        panels += 1;
      }
      if (!upperBlocked && upperH > 0.2) {
        builder.panel({
          center: wallPoint(frame, bayCenter, upperBottom + upperH / 2, panelOffset, 0),
          size: [usableW, upperH, panelThickness],
          rotation: [0, frame.rotationY, 0],
          bevel: 0.01,
          inset: detail >= 0.8,
          fasteners: false,
          material: theme.upperPanel,
        });
        panels += 1;
      } else if (upperBlocked) {
        // Header panel above the door opening.
        const headerBottom = byteHeight(opening);
        const headerH = upperTop - headerBottom;
        if (headerH > 0.12) {
          builder.panel({
            center: wallPoint(frame, bayCenter, headerBottom + headerH / 2, panelOffset, 0),
            size: [usableW, headerH, panelThickness],
            rotation: [0, frame.rotationY, 0],
            bevel: 0.009,
            inset: false,
            fasteners: false,
            material: theme.upperPanel,
          });
          panels += 1;
        }
      }
      // Baseboard and cornice pieces per bay, skipping door thresholds.
      if (!lowerBlocked) {
        const baseCenter = wallPoint(frame, bayCenter, 0.07, WALL_THICKNESS / 2 + 0.035, 0);
        addBox(builder, [usableW + 0.02, 0.14, 0.05], baseCenter, theme.trim, frame.rotationY, 0.01);
      }
      const corniceCenter = wallPoint(frame, bayCenter, h - 0.1, WALL_THICKNESS / 2 + 0.04, 0);
      addBox(builder, [usableW + 0.02, 0.1, 0.065], corniceCenter, theme.trim, frame.rotationY, 0.01);
    }
    // Vertical pilasters between bays.
    for (let bay = 0; bay <= bayCount; bay += 1) {
      const u = -frame.length / 2 + bayW * bay;
      if (Math.abs(u) > frame.length / 2 - 0.03) {
        const cornerU = Math.sign(u) * (frame.length / 2 - 0.09);
        addBox(
          builder,
          [0.16, h, 0.16],
          wallPoint(frame, cornerU, h / 2, WALL_THICKNESS / 2 + 0.045, 0),
          theme.trim,
          frame.rotationY,
          0.014,
        );
        continue;
      }
      if (isCorridor && bay % 2 === 1) continue;
      const blocked = wallOpenings.find((entry) => Math.abs(u - entry.u) < entry.width / 2 + 0.1);
      if (blocked !== undefined) continue;
      addBox(
        builder,
        [0.11, h, 0.07],
        wallPoint(frame, u, h / 2, WALL_THICKNESS / 2 + 0.037, 0),
        theme.trim,
        frame.rotationY,
        0.012,
      );
    }
  }

  // Recessed ceiling light fixtures.
  const fixtures: Vec3[] = [];
  const fixtureRows = isCorridor ? Math.max(2, Math.round(d / 2.6)) : theme.ceilingRows;
  const fixtureCols = isCorridor ? 1 : theme.ceilingColumns;
  for (let row = 0; row < fixtureRows; row += 1) {
    const z = -d / 2 + ((row + 0.5) / fixtureRows) * d;
    for (let col = 0; col < fixtureCols; col += 1) {
      const x = -w / 2 + ((col + 0.5) / fixtureCols) * w;
      const fixtureW = isCorridor ? 0.34 : Math.min(1.0, w / fixtureCols * 0.36);
      const fixtureD = isCorridor ? 0.9 : 0.36;
      addBox(builder, [fixtureW + 0.16, 0.07, fixtureD + 0.16], [x, h - 0.035, z], 'dark', 0, 0.022);
      builder.add({
        shape: 'roundedBox',
        width: fixtureW,
        height: 0.04,
        depth: fixtureD,
        radius: 0.018,
        segments: 1,
        material: 'emissive',
        position: [x, h - 0.076, z],
      });
      fixtures.push([x, h - 0.18, z]);
    }
  }

  // Wall vents for ventilation character.
  const ventFrame = wallFrames.find((entry) => entry.name === (isCorridor ? 'right' : 'front')) as WallFrame;
  const ventA = wallPoint(ventFrame, isCorridor ? d * 0.34 : w * 0.28, h * 0.7, WALL_THICKNESS / 2 + 0.03, 0);
  builder.vent({
    position: ventA,
    rotation: [0, ventFrame.rotationY, 0],
    width: clamp(0.5, 0.25, w * 0.2),
    height: clamp(0.3, 0.16, h * 0.16),
    slats: 7,
    material: 'metal',
  });
  if (!isCorridor) {
    const side = wallFrames.find((entry) => entry.name === 'right') as WallFrame;
    const ventB = wallPoint(side, -d * 0.22, h * 0.66, WALL_THICKNESS / 2 + 0.03, 0);
    builder.vent({
      position: ventB,
      rotation: [0, side.rotationY, 0],
      width: 0.42,
      height: 0.26,
      slats: 6,
      material: 'metal',
    });
  }

  // Ceiling pipe and cable runs.
  if (theme.pipework) {
    const pipeY = h - 0.28;
    const zBack = -d / 2 + 0.42;
    if (isCorridor) {
      const xSide = w / 2 - 0.32;
      builder.pipe({
        points: [
          [xSide, pipeY, -d / 2 + 0.2],
          [xSide, pipeY, 0],
          [xSide, pipeY, d / 2 - 0.2],
        ],
        radius: 0.05,
        material: 'metal',
        flanges: true,
        flangeMaterial: 'accent',
      });
      builder.pipe({
        points: [
          [xSide - 0.14, pipeY - 0.04, -d / 2 + 0.2],
          [xSide - 0.14, pipeY - 0.04, 0],
          [xSide - 0.14, pipeY - 0.04, d / 2 - 0.2],
        ],
        radius: 0.026,
        material: 'dark',
        flanges: false,
      });
      builder.pipe({
        points: [
          [-xSide, pipeY, -d / 2 + 0.2],
          [-xSide, pipeY, 0],
          [-xSide, pipeY, d / 2 - 0.2],
        ],
        radius: 0.035,
        material: 'rust',
        flanges: false,
      });
    } else {
      builder.pipe({
        points: [
          [-w / 2 + 0.3, pipeY, zBack],
          [-w * 0.15, pipeY, zBack],
          [w * 0.15, pipeY, zBack],
          [w / 2 - 0.3, pipeY, zBack],
        ],
        radius: 0.06,
        material: 'metal',
        flanges: true,
        flangeMaterial: 'accent',
      });
      builder.pipe({
        points: [
          [-w / 2 + 0.3, pipeY - 0.05, zBack + 0.15],
          [-w * 0.2, pipeY - 0.05, zBack + 0.15],
          [w * 0.2, pipeY - 0.05, zBack + 0.15],
          [w / 2 - 0.3, pipeY - 0.05, zBack + 0.15],
        ],
        radius: 0.03,
        material: 'dark',
        flanges: false,
      });
      // Suspended cable tray with periodic hangers.
      const trayLength = w * 0.68;
      addBox(builder, [trayLength, 0.05, 0.26], [0, h - 0.38, zBack + 0.5], 'dark', 0, 0.012);
      const hangers = Math.max(2, Math.round(trayLength / 1.6));
      for (let index = 0; index < hangers; index += 1) {
        const x = -trayLength / 2 + (index / Math.max(1, hangers - 1)) * trayLength;
        builder.brace({
          from: [x, h - 0.4, zBack + 0.5],
          to: [x, h - 0.02, zBack + 0.5],
          width: 0.022,
          depth: 0.022,
          material: 'metal',
        });
      }
      for (let cable = 0; cable < 3; cable += 1) {
        const z = zBack + 0.42 + cable * 0.06;
        builder.pipe({
          points: [
            [-trayLength / 2 + 0.08, h - 0.335 + cable * 0.008, z],
            [0, h - 0.335 + cable * 0.008, z],
            [trayLength / 2 - 0.08, h - 0.335 + cable * 0.008, z],
          ],
          radius: 0.018,
          material: cable % 2 === 0 ? 'accent' : 'dark',
          flanges: false,
        });
      }
    }
  } else {
    // Simple conduit over the back wall for lighter interiors.
    builder.pipe({
      points: [
        [-w / 2 + 0.3, h - 0.24, -d / 2 + 0.27],
        [w / 2 - 0.3, h - 0.24, -d / 2 + 0.27],
      ],
      radius: 0.022,
      material: 'metal',
      flanges: false,
    });
  }

  // Wall signage plates beside openings and on side walls.
  const signWall = wallFrames.find((entry) => entry.name === 'back') as WallFrame;
  const signU = isCorridor ? 0 : (preset === 'room' || preset === 'office' ? 1.25 : w * -0.12);
  const signPos = wallPoint(signWall, signU, 1.75, WALL_THICKNESS / 2 + 0.06, 0);
  addBox(builder, [0.44, 0.15, 0.028], signPos, theme.accent, signWall.rotationY, 0.01);
  addBox(
    builder,
    [0.3, 0.026, 0.014],
    wallPoint(signWall, signU, 1.75, WALL_THICKNESS / 2 + 0.082, 0),
    'dark',
    signWall.rotationY,
    0.004,
  );
  if (!isCorridor) {
    const sideSignWall = wallFrames.find((entry) => entry.name === 'left') as WallFrame;
    const sideSign = wallPoint(sideSignWall, d * 0.18, 1.62, WALL_THICKNESS / 2 + 0.06, 0);
    addBox(builder, [0.52, 0.2, 0.03], sideSign, 'accent', sideSignWall.rotationY, 0.009);
    addBox(
      builder,
      [0.34, 0.03, 0.014],
      wallPoint(sideSignWall, d * 0.18, 1.65, WALL_THICKNESS / 2 + 0.08, 0),
      'dark',
      sideSignWall.rotationY,
      0.004,
    );
    addBox(
      builder,
      [0.2, 0.028, 0.014],
      wallPoint(sideSignWall, d * 0.18, 1.58, WALL_THICKNESS / 2 + 0.08, 0),
      'dark',
      sideSignWall.rotationY,
      0.004,
    );
  }

  // A displaced panel and debris near a wall tells a story of use.
  const leanX = isCorridor ? -w / 2 + 0.38 : -w * 0.36;
  const leanZ = isCorridor ? -d * 0.34 : d * 0.28;
  builder.add({
    shape: 'roundedBox',
    width: 0.72,
    height: 0.03,
    depth: 0.46,
    radius: 0.008,
    segments: 1,
    material: theme.trim,
    position: [leanX, 0.2, leanZ],
    rotation: [64, 18 + (seed % 17), 6],
  });

  return {
    doors: doorAnchors,
    fixtures,
    panels,
    floorTiles,
    walls: 4,
  };
}

function byteHeight(opening: Opening | undefined): number {
  return opening !== undefined ? opening.height : 2.16;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
