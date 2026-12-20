import type { Vec3 } from '../core/types.js';
import type { NexusScene } from '../scene/types.js';
import type { QualityPreset } from '../pipeline/types.js';
import type { QualityProfileApplyOptions, QualityProfileApplyReport, QualityProfileSpec } from './profiles.js';

/** Asset categories evaluated with different expectations. */
export type AssetCategory =
  | 'furniture'
  | 'character'
  | 'creature'
  | 'mechanical'
  | 'architecture'
  | 'prop'
  | 'environment'
  | 'generic';

/** Severity of one asset quality issue. */
export type QualityIssueSeverity = 'error' | 'warning' | 'info' | 'review';

/** Technical area of one asset quality issue. */
export type QualityIssueCategory =
  | 'materials'
  | 'textures'
  | 'geometry'
  | 'normals'
  | 'bounds'
  | 'scale'
  | 'skin'
  | 'animation'
  | 'performance'
  | 'lod'
  | 'resources'
  | 'visual-review';

/** One measurable technical issue or review recommendation. */
export interface QualityIssue {
  /** Stable machine-readable issue code, such as `degenerate-triangles`. */
  readonly code: string;
  /** Technical area. */
  readonly category: QualityIssueCategory;
  /** Severity. Errors fail the report; warnings reduce the score. */
  readonly severity: QualityIssueSeverity;
  /** Human-readable explanation with the measured value. */
  readonly message: string;
  /** Optional object, material, or mesh path. */
  readonly path?: string;
  /** Suggested corrective action. */
  readonly suggestion?: string;
  /** Optional measured numeric value. */
  readonly metric?: number;
}

/** Measured technical facts used by the validation report. */
export interface QualityMetrics {
  /** Total rendered triangles in the scene. */
  readonly triangles: number;
  /** Number of renderable meshes. */
  readonly meshCount: number;
  /** Estimated draw calls from renderable meshes. */
  readonly drawCalls: number;
  /** Distinct native materials used by meshes. */
  readonly materialCount: number;
  /** Distinct native textures referenced by those materials. */
  readonly textureCount: number;
  /** Textures referenced by scene materials that are disposed or invalid. */
  readonly missingTextures: number;
  /** Meshes without a usable material. */
  readonly missingMaterials: number;
  /** Triangles with near-zero area. */
  readonly degenerateTriangles: number;
  /** Meshes without vertex normals or with unusable normals. */
  readonly invalidNormalMeshes: number;
  /** Meshes without UV coordinates. */
  readonly missingUvMeshes: number;
  /** Number of skinned meshes. */
  readonly skinnedMeshes: number;
  /** Number of unique skeleton bones. */
  readonly boneCount: number;
  /** Number of skeletal animation clips detected on runtime characters. */
  readonly animationCount: number;
  /** Number of LOD groups. */
  readonly lodGroups: number;
  /** Largest texture edge in pixels found on materials used by the scene. */
  readonly maxTextureSize: number;
  /** Scene axis-aligned bounds. */
  readonly bounds: { readonly min: Vec3; readonly max: Vec3; readonly size: Vec3 };
  /** Number of lights in the scene. */
  readonly lightCount: number;
}

/** Screenshot and human-inspection guidance that accompanies numeric checks. */
export interface VisualReviewGuidance {
  /** True when visual inspection is recommended. Always true: numbers cannot judge art. */
  readonly recommended: boolean;
  /** Suggested review views for this category. */
  readonly views: readonly string[];
  /** Checklist items specific to this category. */
  readonly checklist: readonly string[];
  /** Explanatory note about the limits of automated validation. */
  readonly note: string;
}

/** Result of one asset quality validation. */
export interface QualityReport {
  /** Scene name. */
  readonly assetName: string;
  /** Category rules applied. */
  readonly category: AssetCategory;
  /** True when no error-severity issues were found. */
  readonly passed: boolean;
  /** Score from 0 to 100: errors cost 18 points, warnings cost 4. */
  readonly score: number;
  /** Measured facts. */
  readonly metrics: QualityMetrics;
  /** All issues, ordered errors first, then warnings, info, and review items. */
  readonly issues: readonly QualityIssue[];
  /** Human and screenshot review guidance. */
  readonly visualReview: VisualReviewGuidance;
}

/** Options for `nx.quality.validate()`. */
export interface AssetQualityOptions {
  /** Scene to inspect. The scene is not changed. */
  scene: NexusScene;
  /** Asset category rules. Default: `'generic'`. */
  category?: AssetCategory;
  /** Maximum triangle count before a warning; double this value is an error. Defaults depend on category. */
  maxTriangles?: number;
  /** Maximum estimated draw calls before a warning; double this value is an error. Defaults depend on category. */
  maxDrawCalls?: number;
  /** Maximum distinct materials before a warning. Defaults depend on category. */
  maxMaterials?: number;
  /** Largest allowed texture edge in pixels. Default: 4096. */
  maxTextureSize?: number;
  /** Warn when materials carry no texture maps. Default: true. */
  requireTextures?: boolean;
}

/** The asset quality surface at `nx.quality`. */
export interface QualityValidatorApi {
  /** Runs technical validation and returns measurable issues plus visual review guidance. */
  validate(options: AssetQualityOptions): QualityReport;
  /** Returns the supported asset categories. */
  categories(): readonly AssetCategory[];
  /** Returns every low, medium, high, ultra, and cinematic quality profile with its rendering and asset settings. */
  profiles(): readonly QualityProfileSpec[];
  /** Applies one quality profile to the render pipeline, shadow-casting lights, LOD groups, and future texture generation. */
  applyProfile(profile: QualityPreset, options?: QualityProfileApplyOptions): QualityProfileApplyReport;
}
