import type { BufferGeometry, Group } from 'three';
import type { Vec3 } from '../core/types.js';
import type { MaterialOptions, NexusMaterial } from '../materials/types.js';
import type { NexusScene } from '../scene/types.js';

/** Detail profiles that control real geometry resolution and hardware density. */
export type QualityProfile = 'standard' | 'high' | 'ultra' | 'cinematic';

/** Named material slots resolved by the engine modeling palette. */
export type ModelMaterialKey =
  | 'wood'
  | 'metal'
  | 'leather'
  | 'dark'
  | 'accent'
  | 'emissive'
  | 'glass'
  | 'fabric'
  | 'stone'
  | 'plastic'
  | 'rust'
  | 'organic';

/** Overrides for palette slots used by a builder or preset. */
export type ModelMaterialPalette = Partial<Record<ModelMaterialKey, MaterialOptions | NexusMaterial>>;

/** Built-in high-fidelity procedural model presets. */
export type ModelPreset =
  | 'table'
  | 'desk'
  | 'chair'
  | 'cabinet'
  | 'door'
  | 'shelf'
  | 'bed'
  | 'workbench'
  | 'lab-bench'
  | 'machine'
  | 'server-rack'
  | 'console'
  | 'crate'
  | 'pipe-run'
  | 'window'
  | 'vehicle'
  | 'electronics';

/** Asset library category of a model preset. */
export type ModelPresetCategory =
  | 'furniture'
  | 'industrial'
  | 'electronics'
  | 'laboratory'
  | 'architecture'
  | 'storage'
  | 'vehicle';

/** Descriptive catalog entry for one model preset. */
export interface ModelPresetInfo {
  /** Preset identifier. */
  readonly preset: ModelPreset;
  /** Display name. */
  readonly name: string;
  /** Asset library category. */
  readonly category: ModelPresetCategory;
  /** One-sentence description of the construction and intended use. */
  readonly description: string;
  /** Lowercase search tags. */
  readonly tags: readonly string[];
  /** Default dimensions in meters: width, height, depth. */
  readonly defaultSize: Vec3;
  /** Named material slots used by the preset. */
  readonly materialSlots: readonly ModelMaterialKey[];
  /** Named variants accepted by the preset. */
  readonly variants: readonly string[];
}

/** Axis-aligned bounds of a built model. */
export interface ModelBounds {
  /** Minimum corner. */
  readonly min: Vec3;
  /** Maximum corner. */
  readonly max: Vec3;
  /** Size along each axis. */
  readonly size: Vec3;
}

/** Geometry and construction facts for one built model. */
export interface ModelStats {
  /** Source parts before merging. */
  readonly parts: number;
  /** Draw-call meshes after merging. */
  readonly meshes: number;
  /** Total vertex count. */
  readonly vertices: number;
  /** Total triangle count. */
  readonly triangles: number;
  /** Distinct material handles used. */
  readonly materials: number;
  /** Number of beveled or rounded primitives. */
  readonly bevelParts: number;
  /** Number of generated fasteners. */
  readonly fastenerCount: number;
  /** Detail systems used, such as `panel`, `hinge`, `vent`, `pipe`, `fastener`, `brace`. */
  readonly detailKinds: readonly string[];
  /** Geometry bounds in model space. */
  readonly bounds: ModelBounds;
}

/** Common options for procedural model presets. */
export interface ModelPresetOptions {
  /** Optional display name. Defaults to the preset name and variant. */
  name?: string;
  /** Geometry resolution profile. Default: `'high'`. */
  quality?: QualityProfile;
  /** Width along X in meters. Defaults to the preset default. */
  width?: number;
  /** Height along Y in meters. Defaults to the preset default. */
  height?: number;
  /** Depth along Z in meters. Defaults to the preset default. */
  depth?: number;
  /** Preset variant, such as `drawer` for a desk or `perforated` for a door. */
  variant?: string;
  /** Deterministic variation seed. Integer from 0 to 2147483647. Default: 1. */
  seed?: number;
  /** Detail density multiplier from 0.25 to 2. Default: 1. */
  detail?: number;
  /** Palette slot overrides. */
  palette?: ModelMaterialPalette;
}

/** Options for `nx.modeling.create()`. */
export interface ModelBuilderOptions {
  /** Optional display name. Defaults to a generated id. */
  name?: string;
  /** Geometry resolution profile. Default: `'high'`. */
  quality?: QualityProfile;
  /** Merge parts by material into one mesh per material. Default: true. */
  merge?: boolean;
  /** Palette slot overrides. */
  palette?: ModelMaterialPalette;
}

/** Fastener families produced by procedural detail tools. */
export type FastenerKind = 'bolt' | 'screw' | 'rivet' | 'nut';

/** Options for `builder.fasteners()`. */
export interface FastenerOptions {
  /** Fastener style. Default: `'bolt'`. */
  kind?: FastenerKind;
  /** World/local positions of the fasteners. */
  positions: readonly Vec3[];
  /** Outward surface normal. Default: `[0, 1, 0]`. */
  normal?: Vec3;
  /** Head radius in meters. Range 0.002 to 0.2. Default: 0.012. */
  radius?: number;
  /** Head height in meters. Range 0.001 to 0.2. Default: 0.008. */
  height?: number;
  /** Material slot or material. Default: `'metal'`. */
  material?: ModelMaterialKey | MaterialOptions | NexusMaterial;
}

/** Options for a beveled panel with optional seam and corner fasteners. */
export interface PanelOptions {
  /** Panel center. */
  center: Vec3;
  /** Panel size: width, height, thickness. */
  size: Vec3;
  /** Rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Edge bevel radius in meters. Range 0 to 0.1. Default: 0.006. */
  bevel?: number;
  /** Panel material. Default: `'primary'` maps to `'metal'`. */
  material?: ModelMaterialKey | MaterialOptions | NexusMaterial;
  /** Add a raised inner field for a framed look. Default: true. */
  inset?: boolean;
  /** Add corner fasteners. Default: true. */
  fasteners?: boolean;
  /** Fastener material. Default: `'metal'`. */
  fastenerMaterial?: ModelMaterialKey | MaterialOptions | NexusMaterial;
}

/** Options for a pipe run with flanges. */
export interface PipeOptions {
  /** Polyline of pipe centers. Must contain at least two points. */
  points: readonly Vec3[];
  /** Pipe radius in meters. Range 0.004 to 1. Default: 0.03. */
  radius?: number;
  /** Pipe material. Default: `'metal'`. */
  material?: ModelMaterialKey | MaterialOptions | NexusMaterial;
  /** Add flange rings at the start, end, and bends. Default: true. */
  flanges?: boolean;
  /** Flange material. Default: `'accent'`. */
  flangeMaterial?: ModelMaterialKey | MaterialOptions | NexusMaterial;
}

/** Options for a mechanical hinge with knuckles and leaves. */
export interface HingeOptions {
  /** Hinge center on the rotation axis. */
  position: Vec3;
  /** Rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Hinge length in meters. Range 0.02 to 2. Default: 0.12. */
  length?: number;
  /** Knuckle radius in meters. Range 0.003 to 0.1. Default: 0.012. */
  radius?: number;
  /** Hinge material. Default: `'metal'`. */
  material?: ModelMaterialKey | MaterialOptions | NexusMaterial;
}

/** Options for a framed ventilation grille. */
export interface VentOptions {
  /** Vent center. */
  position: Vec3;
  /** Rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Outer width in meters. Range 0.05 to 4. Default: 0.5. */
  width?: number;
  /** Outer height in meters. Range 0.05 to 4. Default: 0.3. */
  height?: number;
  /** Number of horizontal slats. Integer 2 to 30. Default: 8. */
  slats?: number;
  /** Frame and slat material. Default: `'metal'`. */
  material?: ModelMaterialKey | MaterialOptions | NexusMaterial;
}

/** One elliptical cross-section of a `loft` primitive. */
export interface LoftSection {
  /** Section center in model space. */
  center: Vec3;
  /** Half-width along the section's local X axis in meters. Range 0.0005 to 20. */
  radiusX: number;
  /** Half-depth along the section's local Z axis in meters. Range 0.0005 to 20. */
  radiusZ: number;
  /** Local rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Superellipse exponent: 2 is an ellipse and higher values approach a rounded rectangle. Range 2 to 8. Default: 2. */
  roundness?: number;
}

/** Options for a row of modeled upholstery stitches along a seam. */
export interface StitchesOptions {
  /** Start point of the seam. */
  from: Vec3;
  /** End point of the seam. */
  to: Vec3;
  /** Outward surface normal. Default: `[0, 1, 0]`. */
  normal?: Vec3;
  /** Distance between stitch centers in meters. Range 0.004 to 0.2. Default: 0.018. */
  spacing?: number;
  /** Stitch length along the seam in meters. Range 0.002 to 0.2. Defaults to spacing * 0.62. */
  length?: number;
  /** Stitch thread thickness in meters. Range 0.0005 to 0.05. Defaults to spacing * 0.14. */
  thickness?: number;
  /** Stitch height above the surface in meters. Range 0 to 0.05. Defaults to thickness * 0.6. */
  height?: number;
  /** Material slot or material. Default: `'fabric'`. */
  material?: ModelMaterialKey | MaterialOptions | NexusMaterial;
}

/** Options for a diagonal or structural brace between two points. */
export interface BraceOptions {
  /** Start point. */
  from: Vec3;
  /** End point. */
  to: Vec3;
  /** Brace width in meters. Range 0.005 to 0.5. Default: 0.04. */
  width?: number;
  /** Brace depth in meters. Range 0.005 to 0.5. Default: 0.03. */
  depth?: number;
  /** Brace material. Default: `'metal'`. */
  material?: ModelMaterialKey | MaterialOptions | NexusMaterial;
}

/** Options for adding an existing Three.js geometry as an unmerged part. */
export interface RawGeometryOptions {
  /** Optional part name. */
  name?: string;
  /** Material slot or material. Default: `'dark'`. */
  material?: ModelMaterialKey | MaterialOptions | NexusMaterial;
  /** Local position. Default: `[0, 0, 0]`. */
  position?: Vec3;
  /** Local rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Local scale. Default: 1. */
  scale?: Vec3 | number;
  /** Cast shadows. Default: true. */
  castShadow?: boolean;
  /** Receive shadows. Default: true. */
  receiveShadow?: boolean;
}

type MaterialReference = ModelMaterialKey | MaterialOptions | NexusMaterial;

interface PrimitiveBase {
  /** Material slot or material handle/options. Default depends on the preset or `'metal'`. */
  material?: MaterialReference;
  /** Local position. Default: `[0, 0, 0]`. */
  position?: Vec3;
  /** Local rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Local scale. Default: 1. */
  scale?: Vec3 | number;
  /** Optional part name. */
  name?: string;
  /** Cast shadows. Default: true. */
  castShadow?: boolean;
  /** Receive shadows. Default: true. */
  receiveShadow?: boolean;
}

/** Geometry primitive accepted by `builder.add()`. */
export type ModelPrimitive = PrimitiveBase &
  (
    | {
        /** Axis-aligned box, converted to a rounded box when `bevel` is above zero. */
        shape: 'box';
        /** Width along X. */
        width: number;
        /** Height along Y. */
        height: number;
        /** Depth along Z. */
        depth: number;
        /** Edge bevel radius. Default: 0. */
        bevel?: number;
        /** Bevel segments. Integer 1 to 6. Default: 2. */
        bevelSegments?: number;
      }
    | {
        /** Rounded box primitive. */
        shape: 'roundedBox';
        /** Width along X. */
        width: number;
        /** Height along Y. */
        height: number;
        /** Depth along Z. */
        depth: number;
        /** Corner and edge radius. */
        radius: number;
        /** Bevel segments. Integer 1 to 6. Default: 2. */
        segments?: number;
      }
    | {
        /** Cylinder or truncated cone primitive. */
        shape: 'cylinder';
        /** Top radius. Defaults to `radiusBottom`. */
        radiusTop?: number;
        /** Bottom radius. Default: 0.5. */
        radiusBottom?: number;
        /** Height along Y. */
        height: number;
        /** Radial segment count. Default: 16. */
        radialSegments?: number;
        /** Leave ends open. Default: false. */
        openEnded?: boolean;
      }
    | {
        /** UV sphere primitive. */
        shape: 'sphere';
        /** Radius. */
        radius: number;
        /** Horizontal segments. Default: 24. */
        widthSegments?: number;
        /** Vertical segments. Default: 16. */
        heightSegments?: number;
      }
    | {
        /** Capsule primitive aligned to Y. */
        shape: 'capsule';
        /** Radius. */
        radius: number;
        /** Cylinder length between caps. */
        length: number;
        /** Cap segments. Default: 8. */
        capSegments?: number;
        /** Radial segments. Default: 16. */
        radialSegments?: number;
      }
    | {
        /** Torus primitive in the XY plane. */
        shape: 'torus';
        /** Ring radius. */
        radius: number;
        /** Tube radius. */
        tube: number;
        /** Radial segments. Default: 12. */
        radialSegments?: number;
        /** Tubular segments. Default: 32. */
        tubularSegments?: number;
        /** Arc in radians. Default: 2 PI. */
        arc?: number;
      }
    | {
        /** 2D profile extruded along Z with optional bevel. */
        shape: 'profile';
        /** Closed outline points in the XY plane. */
        points: readonly (readonly [number, number])[];
        /** Extrusion depth. Range 0.001 to 20. */
        depth: number;
        /** Outline bevel size. Default: 0. */
        bevel?: number;
        /** Bevel thickness. Default: 0. */
        bevelThickness?: number;
        /** Bevel segments. Default: 1. */
        bevelSegments?: number;
        /** Curve segments. Default: 8. */
        curveSegments?: number;
      }
    | {
        /** Smooth lofted skin between elliptical cross-sections, for organic and sculpted forms. */
        shape: 'loft';
        /** Cross-sections in order. Must contain at least two. */
        sections: readonly LoftSection[];
        /** Radial segments per ring. Integer 6 to 64. Default: 20. */
        radialSegments?: number;
        /** Close the first and last section. Default: true. */
        caps?: boolean;
      }
    | {
        /** Puffed upholstery cushion with crowned faces and rounded edges. */
        shape: 'cushion';
        /** Width along X. */
        width: number;
        /** Height along Y. */
        height: number;
        /** Depth along Z. */
        depth: number;
        /** Corner softness radius in meters. Defaults to 12 percent of the smaller face edge. */
        radius?: number;
        /** Face crown as a fraction of thickness. Range 0 to 0.45. Default: 0.16. */
        crown?: number;
        /** Surface segments. Integer 1 to 6. Default: 2. */
        segments?: number;
      }
    | {
        /** Profile of revolution around Y. */
        shape: 'lathe';
        /** Profile points as [radius, y]. */
        profile: readonly (readonly [number, number])[];
        /** Radial segments. Default: 24. */
        segments?: number;
      }
    | {
        /** Tube swept along a 3D path. */
        shape: 'tube';
        /** Path points. Must contain at least two points. */
        points: readonly Vec3[];
        /** Tube radius. */
        radius: number;
        /** Length segments. Default: 32. */
        tubularSegments?: number;
        /** Cross-section segments. Default: 10. */
        radialSegments?: number;
        /** Close the loop. Default: false. */
        closed?: boolean;
      }
  );

/** Mutable builder for procedural high-detail models. */
export interface NexusModelBuilder {
  /** Builder display name. */
  readonly name: string;
  /** Geometry resolution profile. */
  readonly quality: QualityProfile;
  /** Adds one geometry primitive. */
  add(part: ModelPrimitive): this;
  /** Adds an existing Three.js geometry as a separate, unmerged mesh. */
  addGeometry(geometry: BufferGeometry, options?: RawGeometryOptions): this;
  /** Adds a pattern of bolts, screws, rivets, or nuts. */
  fasteners(options: FastenerOptions): this;
  /** Adds a beveled panel with an inset field and corner fasteners. */
  panel(options: PanelOptions): this;
  /** Adds a pipe run or cable with flange rings. */
  pipe(options: PipeOptions): this;
  /** Adds a mechanical hinge. */
  hinge(options: HingeOptions): this;
  /** Adds a framed ventilation grille. */
  vent(options: VentOptions): this;
  /** Adds a row of modeled upholstery stitches along a seam. */
  stitches(options: StitchesOptions): this;
  /** Adds a structural brace between two points. */
  brace(options: BraceOptions): this;
  /** Builds the merged model template. */
  build(): NexusModel;
}

/** Options for placing a built model instance in a scene. */
export interface ModelInstanceOptions {
  /** Scene that owns the instance. */
  scene: NexusScene;
  /** Optional display name. Defaults to the model name. */
  name?: string;
  /** Initial position. Default: `[0, 0, 0]`. */
  position?: Vec3;
  /** Initial rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Initial scale. Default: 1. */
  scale?: Vec3 | number;
  /** Initial visibility. Default: true. */
  visible?: boolean;
  /** Cast shadows on every mesh. Default: true. */
  castShadow?: boolean;
  /** Receive shadows on every mesh. Default: true. */
  receiveShadow?: boolean;
}

/** Public handle for one model placed in a scene. */
export interface NexusModelInstance {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Source model id. */
  readonly modelId: string;
  /** Id of the scene that owns this instance. */
  readonly sceneId: string;
  /** Native group. Use it for advanced animation or grouping. */
  readonly object: Group;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Sets position and returns this instance. */
  setPosition(x: number, y: number, z: number): this;
  /** Sets rotation in degrees and returns this instance. */
  setRotation(x: number, y: number, z: number): this;
  /** Sets positive scale and returns this instance. */
  setScale(x: number, y: number, z: number): this;
  /** Sets visibility and returns this instance. */
  setVisible(visible: boolean): this;
  /** Removes the instance from its scene and releases it. */
  dispose(): void;
}

/** Reusable built model template with merged multi-material meshes. */
export interface NexusModel {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Preset that built the model, or null for a custom builder model. */
  readonly preset: ModelPreset | null;
  /** Geometry resolution profile used for the build. */
  readonly quality: QualityProfile;
  /** Geometry and construction statistics. */
  readonly stats: ModelStats;
  /** Model-space bounds. */
  readonly bounds: ModelBounds;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Creates an independent placed instance in a scene. */
  instantiate(options: ModelInstanceOptions): NexusModelInstance;
  /** Disposes all live instances and the model geometry. */
  dispose(): void;
}

/** The procedural modeling surface at `nx.modeling`. */
export interface ModelingApi {
  /** Creates an empty model builder. */
  create(options?: ModelBuilderOptions): NexusModelBuilder;
  /** Builds a preset model. */
  build(preset: ModelPreset, options?: ModelPresetOptions): NexusModel;
  /** Returns the preset catalog with names, categories, tags, sizes, and variants. */
  presets(): readonly ModelPresetInfo[];
  /** Returns a copy of all live model templates. */
  list(): readonly NexusModel[];
}
