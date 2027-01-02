// The people as scanned bodies (Microsoft Rocketbox, MIT; packed by scripts/assets/people): one batch a person and level
// of detail, skinned from a texture of bone matrices a row an instance. What each one's bones do is worked out by his
// Body (people/body.ts), from what CrowdView says he is doing; or, for a rider or a swimmer, from the joints CrowdView
// puts: the spine and head as it turns them, hands and feet brought to its hands and ankles.
//
// Fingers cost nothing a frame: each hand is in one or two of a few poses worked out once for each body (people/hands.ts),
// which the shader reads from a table and hangs on the hand's own matrix.
import * as THREE from 'three';
import { clamp } from '../core/math';
import type { Appearance, Character } from '../sim/entities';
import { isWoman } from '../sim/appearance';
import { SKELETON } from '../sim/pose';
import { WetClothes } from './people/wetClothes';
import { trunkOf, type Trunk } from './people/carry';
import { castFrom, doubleOf, TWINS_WITHIN, type Cast } from './people/casting';
import { Body, hash, makeAct, STILL, type Act, type Mien } from './people/body';
import { azurPatch } from './textures/azur';
import { CLOTH_MAP, CLOTH_PARS, CLOTH_WET, JEANS_EDGE, clothKeys, cutOut, dye, DYES } from './people/cloth';
import { HAND, HAND_TEXELS, writeHandPoses, type Grip } from './people/hands';
import { addLate, decodeMoves, type MotionSet, type RawMoves } from './people/motions';
import { KAI, mannerOf, shapesOf, type Manner } from './people/manner';
import { BATHERS, ELDERS, PEOPLE_AT, type PlaceName } from './people/places';
import { headwearOf, onHead, skullOf, type Headwear, type Skull } from './people/headwear';
import type { Solid } from './people/ragdoll';
import { skinShader } from './people/skin';
import { ARMS, CHEST, chain, CLAVICLES, FACE_AT, FINGERS, FINGERS_AT, HEAD, JAW_AT, LEGS, limbFrame, makeRig, middle, N, NECK, PELVIS, Q, SOFT, SOFT_AT, SPINE, SPINE1, V, type RestBone, type Rig } from './people/rig';

const LOD_COUNT = 3;
/** Drawn at the first level of detail he is at least this tall for (pixels). */
const LOD_PIXELS = [170, 60, 0] as const;
/** Feet find the ground under them, eyes move and heads turn for those at least this tall (pixels). */
const NEAR_PIXELS = 60;
const MAX = 240;
const MAX_EACH = 64;
/** A person's row: his bones, his eyes', lids' and jaw's, a texel for how far each of the soft ones is shifted, one for each hand (its pose, the one it leaves, how far, whose hands), and the colours of his clothes, skin and hair (cloth.ts). */
const SHIFTS_AT = SOFT_AT * 3;
const HANDS_AT = SHIFTS_AT + SOFT.length;
const DYE_AT = HANDS_AT + 2;
const TEXELS = DYE_AT + DYES;
const PER_ROW = 8;
const WIDTH = TEXELS * PER_ROW;
/**
 * Bodies kept at a time: each is some 13 MB of skin on the graphics card. Over KEPT the ones nobody here has are
 * dropped, and the table of hand poses has room for MAX_PEOPLE.
 */
const MAX_PEOPLE = 64;
const KEPT = 46;
/** Who is wanted here is looked over this often (s), for those this near (m). */
const WANT_EVERY = 0.5;
const WANT_WITHIN = 220;
/** A list so long need not be whole for somebody to be cast from it for good. */
const ENOUGH = 8;
/** Wrist to the middle of the palm (m), for a hand CrowdView puts that holds nothing. */
const PALM = 0.085;
/** An eyelid closes by this much (rad), the lower one and the jaw by these. */
const LID = 0.62;
const LOWER_LID = 0.16;
/** ...and is drawn back by this when he stares. */
const WIDE_LID = 0.16;
const JAW = 0.3;

/** One body: its skeleton, and its batches. */
interface Person {
  name: string;
  woman: boolean;
  rig: Rig;
  skins: THREE.Texture[];
  /** When somebody was last drawn as him. */
  used: number;
  /** Its row in the table of hand poses. */
  at: number;
  lods: Batch[];
  /** Where straps lie on him (carry.ts), and hats (headwear.ts). */
  trunk: Trunk;
  skull: Skull;
}

interface Batch {
  mesh: THREE.Mesh;
  geometry: THREE.InstancedBufferGeometry;
  bounds: THREE.Box3;
  row: Float32Array;
  fade: Float32Array;
  n: number;
}

/** What is kept of a character from frame to frame. */
interface State {
  person: Person;
  cast: Cast<Person>;
  body: Body;
  dye: Float32Array;
  /** How his build stretches each bone's flesh (manner.ts), and where his straps then lie. */
  shapes: ReturnType<typeof shapesOf>;
  trunk: Trunk;
  headwear: Headwear;
  wet: WetClothes;
  frame: number;
  time: number;
  hold: number;
}

/** Who may be drawn as whom. (Whoever is in a gang or another player's character wears clothes that take their colour.) */
export const CAST = {
  player: ['male_adult_12'],
  guest: ['male_adult_13', 'male_adult_18', 'male_adult_06', 'male_adult_08', 'male_adult_14', 'business_male_06'],
  cop: { m: ['security_male_01', 'police_male_07', 'police_male_06', 'police_male_03'], f: ['security_female_01'] },
  swat: ['police_male_02'],
  medic: { m: ['medical_male_02'], f: ['medical_female_03'] },
  fire: ['fire_male_06'],
  /** Whoever works at the docks' containers: in rough clothes, not in a suit or a skirt. */
  docker: { m: ['construction_male_01', 'construction_male_03', 'construction_male_04', 'construction_male_07', 'construction_male_08', 'wood_male_01', 'delivery_male_01'], f: ['construction_female_01', 'female_adult_04'] },
  gang: { m: ['male_adult_10', 'male_adult_18', 'male_adult_07', 'male_adult_08', 'male_adult_09'], f: ['female_adult_13', 'female_adult_02'] },
  mission: ['male_adult_03', 'male_adult_06', 'business_male_02', 'male_adult_11', 'male_adult_13', 'wood_male_01'],
  /** (Elsewhere than in a town's street: PEOPLE_AT.) */
  civilian: PEOPLE_AT.street,
} as const;
// The same two neighbours come back for the next shift. The technician stays for supper.
const ELM_STAFF = { cook: ['female_adult_14'], repairer: ['male_adult_14'] } as const;
// Keep the same face after leaving the trail, even if another actor has been spawned first.
export const MAIL_CAST: Readonly<Record<string, readonly string[]>> = {
  mail_vic: ['security_male_01'], mail_nell: ['business_female_01'], mail_deputy: ['police_male_07'],
};
const COMIC_CAST = [['male_adult_07'], ['female_party_02'], ['male_adult_13']] as const;
// Jackets, boots and hoodies outside, knitwear in the lodge. Both station uniforms take the same red dye.
const MOUNTAIN = {
  host: { m: ['male_adult_10'], f: ['female_adult_14'] },
  barista: ['female_adult_09'],
  local: { m: ['male_adult_02', 'male_adult_13', 'male_adult_14'], f: ['female_adult_04', 'female_adult_05', 'female_adult_07'] },
  trail: { m: ['male_adult_04', 'male_adult_07', 'male_adult_17', 'male_adult_18'], f: ['female_adult_04', 'female_adult_07', 'female_adult_14'] },
} as const;
const CLUB_GUESTS = {
  m: CAST.civilian.m.filter(n => n !== 'male_adult_07' && n !== 'male_adult_13'),
  f: CAST.civilian.f.filter(n => n !== 'female_party_02' && n !== 'medical_female_01'),
};
/** Who looks the part of what someone wears for work (Appearance.wear, the bank's people): men, and women where there are any. */
export const WORK_CAST: Readonly<Record<NonNullable<Appearance['wear']>, { m: readonly string[]; f: readonly string[] }>> = {
  guard: { m: ['security_male_01'], f: ['security_female_01'] },
  suit: { m: ['business_male_02'], f: ['business_female_01'] },
  // (Four behind a counter, no two alike: one balding, a young one in a pullover, auburn hair, a grey jacket.)
  shirt: { m: ['male_adult_14', 'male_adult_02'], f: ['female_adult_15', 'female_adult_09'] },
};
/** The story's contacts (sim/missions/people.ts), whom nobody else looks like. */
export const CONTACT_CAST: Readonly<Record<string, readonly string[]>> = { lou: ['business_female_02'], dex: ['business_male_05'], vera: ['business_female_04'], owner: ['business_male_06'], sergeant: ['police_male_07'], teo: ['male_adult_16'], marisol: ['female_adult_11'], pepe: ['male_adult_05'], walt: ['male_adult_03'], kit: ['female_adult_02'] };

/** Whoever must be there at once when he is called. */
const ALWAYS: readonly string[] = [...CAST.player, ...CAST.cop.m, ...CAST.cop.f, ...CAST.swat, ...CAST.medic.m, ...CAST.medic.f, ...CAST.fire, ...CONTACT_CAST.lou!, ...CONTACT_CAST.dex!, ...CONTACT_CAST.vera!];
/** Faces of their own: nobody in the crowd stands in with them. */
const KNOWN: ReadonlySet<string> = new Set([...CAST.player, ...CAST.swat, ...CAST.fire, 'business_female_02', 'business_male_05', 'business_female_04']);

/** Whom the story names. */
const isNamed = (c: Character): boolean => !!c.contact || c.role === 'mission' || c.comic !== undefined;

const X = new THREE.Vector3(1, 0, 0);
const LIDS = [[0, 1], [1, 1], [0, -1], [1, -1]] as const;
const T = {
  a: V(), b: V(), c: V(), s: V(), up: V(), target: V(), mid: V(), hinge: V(), eye: V(), q: Q(), r: Q(), body: Q(), head: Q(),
  m: new THREE.Matrix4(), e: new THREE.Euler(0, 0, 0, 'YXZ'),
};

export type MaterialPatch = (shader: THREE.WebGLProgramParametersWithUniforms) => void;

/**
 * The inside of a mouth: teeth, gums, tongue and cheeks have the same place in every head's part of the atlas, three
 * boxes of it (uv: left, top, right, bottom).
 */
const MOUTH_UV = [[0, 480, 84.5, 768], [0, 560, 107.5, 688], [97, 633, 151, 768]].map(([x, y, X, Y]) => [(1024 + x!) / 2048, (256 + y!) / 1024, (1024 + X!) / 2048, (256 + Y!) / 1024] as const);

/** The hair's cards are drawn from this far along the atlas on (scripts/assets/people/export.py, CELL). */
const CARDS_U = 0.875;
const CARDS_V = 0.75;
/** Hair cutouts use the same threshold in colour, sun shadows and contact shadows. */
const HAIR_ALPHA_TEST = 0.4;

/**
 * Turns the normals of the hair's cards out from the head. A card is a flat strip standing at any angle to the hair about
 * it, and with its own normals one lay pale or black as a slab across the rest; lit as the head under them is, they
 * read as one head of hair.
 */
function brushed(g: THREE.BufferGeometry, rig: Rig): void {
  const [uv, pos, nor] = [g.getAttribute('uv'), g.getAttribute('position'), g.getAttribute('normal')];
  const c = rig.restP[HEAD]!;
  const n = new THREE.Vector3();
  for (let i = 0; i < uv.count; i++) {
    if (uv.getX(i) <= CARDS_U || uv.getY(i) <= CARDS_V || uv.getY(i) >= 1) continue;
    // (Hair hanging past the jaw faces out, not down.)
    n.set(pos.getX(i) - c.x, Math.max(0, pos.getY(i) - c.y - 0.06), pos.getZ(i) - c.z - 0.01).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  nor.needsUpdate = true;
}

/** Something CrowdView has a rider's hand hold: where it is, how, and which way his elbow goes. */
interface Hold {
  on: boolean;
  m: THREE.Matrix4;
  grip: Grip;
  pole: THREE.Vector3;
}

const skinsOf = (m: THREE.MeshStandardMaterial): THREE.Texture[] => [...new Set([m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap])].filter((t) => t !== null);

export class AvatarCrowd {
  readonly group = new THREE.Group();
  private readonly people = new Map<string, Person>();
  private readonly states = new Map<Character, State>();
  /** Who everybody in the world has been drawn as, those out of view too. */
  private readonly cast = new Map<Character, Cast<Person>>();
  private readonly data: Float32Array;
  /** What the face of the character begun is doing, for CrowdView to say before he is posed. */
  readonly mien: Mien = { ...STILL };
  private readonly bones: THREE.DataTexture;
  private readonly fingers: THREE.DataTexture;
  private motions: MotionSet | null = null;
  /** Where each row's head turns. */
  private readonly heads = new Float32Array(MAX * 3);
  private rows = 0;
  private frame = 0;
  private time = 0;
  private dt = 0;
  private poseDt = 0;
  private fresh = false;
  /** The character being posed, whether his Body has posed him, and the joints put for him so far (CrowdView.put). */
  private now: State | null = null;
  private posed = false;
  private readonly body = new THREE.Matrix4();
  private readonly head = new THREE.Matrix4();
  private hasBody = false;
  private hasHead = false;
  private curl = 0;
  private readonly limbs = Array.from({ length: 4 }, () => ({ on: false, mid: V(), end: V(), side: V(), q: Q() }));
  private readonly pending = { root: V(), mid: V(), side: V() };
  private readonly holds = Array.from({ length: 2 }, (): Hold => ({ on: false, m: new THREE.Matrix4(), grip: { q: Q(), wrist: V(), pose: HAND.grip }, pole: V() }));
  private readonly act: Act = makeAct();
  /** Skins not on the graphics card yet, the first people's last. */
  private skins: THREE.Texture[] = [];
  /** Fetches a body (assets/people.ts), which then comes with add(); the ones asked for, and the row of the hands' table each has. */
  fetch: ((name: string) => void) | null = null;
  private readonly asked = new Set<string>();
  private readonly rowsFree = Array.from({ length: MAX_PEOPLE }, (_, i) => MAX_PEOPLE - 1 - i);
  private wantAt = 0;
  /** What sort of place (x, z) is, and whether it is a warm dry day (CrowdView). */
  placeAt: (x: number, z: number) => PlaceName = () => 'street';
  warm = false;
  /** What falling bodies land on and lean against (CrowdView.bindGround). */
  solid: Solid | null = null;

  constructor(private readonly patch: MaterialPatch, private readonly depthPatch: MaterialPatch) {
    this.group.name = 'people';
    this.group.matrixAutoUpdate = false;
    const texture = (data: Float32Array, w: number, h: number) => {
      const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
      t.minFilter = t.magFilter = THREE.NearestFilter;
      t.needsUpdate = true;
      return t;
    };
    const rows = Math.ceil(MAX / PER_ROW);
    this.data = new Float32Array(WIDTH * rows * 4);
    this.bones = texture(this.data, WIDTH, rows);
    this.fingers = texture(new Float32Array(HAND_TEXELS * MAX_PEOPLE * 4), HAND_TEXELS, MAX_PEOPLE);
  }

  get ready(): boolean {
    return this.people.size > 0;
  }

  /** The next skin to upload, or undefined: the renderer takes one a frame, so nobody's costs a hitch as he first comes into view. */
  nextSkin(): THREE.Texture | undefined {
    return this.skins.pop();
  }

  /** The graphics card lost them all: once more. */
  reupload(): void {
    this.skins = [...this.people.values()].flatMap((p) => p.skins).reverse();
  }

  get drawn(): number {
    return this.rows;
  }

  /** The motions everyone moves by (moves.json): nobody is drawn as a scanned body before they are in. */
  setMotions(raw: RawMoves): void {
    this.motions = decodeMoves(raw);
  }

  /** The motions of anger and fear, the other walks and the rest, after them (moods.json). */
  setMoods(raw: Pick<RawMoves, 'clips'>): void {
    if (this.motions) addLate(this.motions, raw);
  }

  /** Where every head drawn last frame turns. */
  drawnHeads(): THREE.Vector3[] {
    return Array.from({ length: this.rows }, (_, i) => new THREE.Vector3().fromArray(this.heads, i * 3));
  }

  /** Three supplies the body's map when casting a shadow. During warm-up the first skins are still loading. */
  depthMaterial(map: THREE.Texture | null = null): THREE.MeshDepthMaterial {
    const depth = new THREE.MeshDepthMaterial({ map, alphaTest: HAIR_ALPHA_TEST });
    depth.onBeforeCompile = (shader) => {
      this.depthPatch(shader);
      this.skin(shader, false);
    };
    depth.customProgramCacheKey = () => 'people-depth';
    return depth;
  }

  /** Adds a body from its decoded GLB (scripts/assets/people/build.mjs). */
  add(name: string, scene: THREE.Object3D): void {
    const rest = (scene.userData.rest ?? scene.children[0]?.userData.rest) as RestBone[];
    const rig = makeRig(rest);
    const lods: Batch[] = [];
    let material: THREE.MeshStandardMaterial | null = null;
    const depth = this.depthMaterial();
    for (let i = 0; i < LOD_COUNT; i++) {
      const src = scene.getObjectByName(`lod${i}`) as THREE.Mesh | undefined;
      if (!src) continue;
      if (!material) {
        material = src.material as THREE.MeshStandardMaterial;
        material.transparent = false;
        material.alphaTest = HAIR_ALPHA_TEST;
        // (A card of hair has both its faces in the mesh, each drawn from its own side alone.)
        material.side = material.shadowSide = THREE.FrontSide;
        if (material.map) material.map.anisotropy = 4;
        const badge = cutOut(name) ? azurPatch() : null;
        if (badge) material.addEventListener('dispose', () => badge.dispose());
        material.onBeforeCompile = (shader) => {
          shader.uniforms.backPatch = { value: badge };
          this.patch(shader);
          this.skin(shader, true);
          this.dress(shader, name);
          skinShader(shader);
          this.mouth(shader, rig);
          // (Hair is near black, and what the sky and the sun lay on it showed each lit card as a grey patch on the shaded ones.)
          shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
	if ( vMapUv.x > ${CARDS_U} && vMapUv.y > ${CARDS_V} ) {
		material.specularColor *= 0.3;
		material.specularColorBlended *= 0.3;
		material.specularF90 *= 0.3;
	}`);
        };
        material.customProgramCacheKey = () => 'people';
      }
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setIndex(src.geometry.index);
      brushed(src.geometry, rig);
      for (const [from, to] of [['position', 'position'], ['normal', 'normal'], ['uv', 'uv'], ['_bone', 'aBone'], ['_weight', 'aWeight']] as const) geometry.setAttribute(to, src.geometry.getAttribute(from));
      const row = new Float32Array(MAX_EACH);
      const fade = new Float32Array(MAX_EACH);
      geometry.setAttribute('aRow', new THREE.InstancedBufferAttribute(row, 1).setUsage(THREE.DynamicDrawUsage));
      geometry.setAttribute('instanceFade', new THREE.InstancedBufferAttribute(fade, 1).setUsage(THREE.DynamicDrawUsage));
      geometry.instanceCount = 0;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `person-${name}-${i}`;
      mesh.customDepthMaterial = depth;
      mesh.castShadow = mesh.receiveShadow = true;
      // Skinning puts the vertices in the world. Test the posed batch against each
      // camera, so a lamp need not draw everyone on the street into its shadow map.
      const bounds = new THREE.Box3();
      mesh.matrixAutoUpdate = false;
      mesh.intersectsFrustum = (frustum) => frustum.intersectsBox(bounds);
      mesh.visible = false;
      this.group.add(mesh);
      lods.push({ mesh, geometry, bounds, row, fade, n: 0 });
    }
    const at = this.rowsFree.pop();
    if (!lods.length || at === undefined || !this.motions) return;
    writeHandPoses(rig, this.motions.hands, this.fingers.image.data as Float32Array, at * HAND_TEXELS * 4);
    this.fingers.needsUpdate = true;
    const skins = skinsOf(material!);
    this.asked.add(name);
    this.people.set(name, { name, woman: name.includes('female'), rig, at, lods, skins, used: this.time, trunk: trunkOf(lods[lods.length - 1]!.geometry, rig), skull: skullOf(lods[0]!.geometry, rig) });
    this.skins.unshift(...skins);
  }

  /** Forgets a body nobody here has: it is fetched again when somebody does. */
  private drop(p: Person): void {
    for (const b of p.lods) {
      this.group.remove(b.mesh);
      b.geometry.dispose();
      (b.mesh.customDepthMaterial as THREE.Material).dispose();
    }
    (p.lods[0]!.mesh.material as THREE.Material).dispose();
    for (const t of p.skins) {
      t.dispose();
      (t.image as Partial<ImageBitmap>).close?.();
    }
    this.skins = this.skins.filter((t) => !p.skins.includes(t));
    this.rowsFree.push(p.at);
    this.people.delete(p.name);
    this.asked.delete(p.name);
  }

  /** Has the bodies of this place fetched, and of whoever is near and has no body yet; drops one nobody has where there are too many. */
  private want(everyone: readonly Character[], x: number, z: number): void {
    if (!this.fetch || this.time < this.wantAt) return;
    this.wantAt = this.time + WANT_EVERY;
    const here = PEOPLE_AT[this.placeAt(x, z)];
    const names = new Set<string>([...ALWAYS, ...here.m, ...here.f]);
    for (const c of everyone) {
      if (c.removed || this.cast.has(c) || Math.hypot(c.pos.x - x, c.pos.z - z) > WANT_WITHIN) continue;
      const list = this.listOf(c, false);
      names.add(list[Math.floor(hash(c.id, 7) * list.length)]!);
    }
    for (const n of names) {
      if (this.asked.has(n)) continue;
      this.asked.add(n);
      this.fetch(n);
    }
    if (this.people.size <= KEPT) return;
    const taken = new Set([...this.cast.values(), ...this.states.values()].map((s) => s.person));
    let old: Person | null = null;
    for (const p of this.people.values()) if (!taken.has(p) && !names.has(p.name) && p.used < (old?.used ?? Infinity)) old = p;
    if (old) this.drop(old);
  }

  private skin(shader: THREE.WebGLProgramParametersWithUniforms, lit: boolean): void {
    shader.uniforms.boneRows = { value: this.bones };
    shader.uniforms.handPoses = { value: this.fingers };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform highp sampler2D boneRows;
uniform highp sampler2D handPoses;
attribute vec4 aBone;
attribute vec4 aWeight;
attribute float aRow;
vec4 boneTexel( int i ) {
  int t = int( aRow + 0.5 ) * ${TEXELS} + i;
  return texelFetch( boneRows, ivec2( t % ${WIDTH}, t / ${WIDTH} ), 0 );
}`,
      )
      .replace(
        'void main() {',
        `void main() {
	vec4 bone0 = vec4( 0.0 );
	vec4 bone1 = vec4( 0.0 );
	vec4 bone2 = vec4( 0.0 );
	for ( int i = 0; i < 4; i ++ ) {
		if ( aWeight[ i ] <= 0.0 ) continue;
		int b = int( aBone[ i ] + 0.5 );
		if ( b < ${FINGERS_AT} ) {
			vec3 shift = vec3( 0.0 );
			if ( b >= ${SOFT_AT} ) {
				shift = boneTexel( ${SHIFTS_AT - SOFT_AT} + b ).xyz;
				b = b == ${SOFT_AT + 1} ? ${JAW_AT} : ${HEAD};
			}
			b *= 3;
			bone0 += aWeight[ i ] * ( boneTexel( b ) + vec4( 0.0, 0.0, 0.0, shift.x ) );
			bone1 += aWeight[ i ] * ( boneTexel( b + 1 ) + vec4( 0.0, 0.0, 0.0, shift.y ) );
			bone2 += aWeight[ i ] * ( boneTexel( b + 2 ) + vec4( 0.0, 0.0, 0.0, shift.z ) );
			continue;
		}
		// A finger: its pose in the hand at rest, and the hand.
		b -= ${FINGERS_AT};
		int side = b / ${FINGERS.length / 2};
		int palm = ( side == 0 ? ${ARMS[0] + 2} : ${ARMS[1] + 2} ) * 3;
		vec4 hand = boneTexel( ${HANDS_AT} + side );
		ivec2 to = ivec2( ( int( hand.x + 0.5 ) * ${FINGERS.length} + b ) * 3, int( hand.w + 0.5 ) );
		vec4 f0 = texelFetch( handPoses, to, 0 );
		vec4 f1 = texelFetch( handPoses, to + ivec2( 1, 0 ), 0 );
		vec4 f2 = texelFetch( handPoses, to + ivec2( 2, 0 ), 0 );
		if ( hand.z < 1.0 ) {
			ivec2 was = ivec2( ( int( hand.y + 0.5 ) * ${FINGERS.length} + b ) * 3, to.y );
			f0 = mix( texelFetch( handPoses, was, 0 ), f0, hand.z );
			f1 = mix( texelFetch( handPoses, was + ivec2( 1, 0 ), 0 ), f1, hand.z );
			f2 = mix( texelFetch( handPoses, was + ivec2( 2, 0 ), 0 ), f2, hand.z );
		}
		vec4 h0 = boneTexel( palm );
		vec4 h1 = boneTexel( palm + 1 );
		vec4 h2 = boneTexel( palm + 2 );
		bone0 += aWeight[ i ] * ( h0.x * f0 + h0.y * f1 + h0.z * f2 + vec4( 0.0, 0.0, 0.0, h0.w ) );
		bone1 += aWeight[ i ] * ( h1.x * f0 + h1.y * f1 + h1.z * f2 + vec4( 0.0, 0.0, 0.0, h1.w ) );
		bone2 += aWeight[ i ] * ( h2.x * f0 + h2.y * f1 + h2.z * f2 + vec4( 0.0, 0.0, 0.0, h2.w ) );
	}
	// (Weights rounded to bytes do not add up to 1, and a 250th short moves a point a metre a few hundred metres out.)
	float bones = 1.0 / dot( aWeight, vec4( 1.0 ) );
	bone0 *= bones;
	bone1 *= bones;
	bone2 *= bones;`,
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 p = vec4( transformed, 1.0 );
  transformed = vec3( dot( bone0, p ), dot( bone1, p ), dot( bone2, p ) );
}`);
    if (lit) shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
objectNormal = normalize( vec3( dot( bone0.xyz, objectNormal ), dot( bone1.xyz, objectNormal ), dot( bone2.xyz, objectNormal ) ) + vec3( 0.0, 1e-5, 0.0 ) );`);
  }

  /**
   * The inside of the mouth has light of its own: what falls in between the lips, less the further back. The shadow map
   * is too coarse for a mouth: its edge ran across the opening, one corner black and the rest grey with the sky's sheen.
   */
  private mouth(shader: THREE.WebGLProgramParametersWithUniforms, rig: Rig): void {
    shader.uniforms.lips = { value: rig.restP[SOFT_AT]! };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 lips;\nvarying float vBehindLips;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
	vBehindLips = abs( position.x ) < 0.045 && abs( position.y - lips.y ) < 0.05 ? lips.z - position.z : -1.0;`);
    const within = MOUTH_UV.map((b) => `( all( greaterThan( vMapUv, vec2( ${b[0].toFixed(5)}, ${b[1].toFixed(5)} ) ) ) && all( lessThan( vMapUv, vec2( ${b[2].toFixed(5)}, ${b[3].toFixed(5)} ) ) ) )`).join(' || ');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBehindLips;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	if ( vBehindLips > -0.02 && ( ${within} ) ) {
		// (The atlas has its flesh all but black, and the tongue grey: dark red instead, the teeth as they are.)
		float flesh = 1.0 - smoothstep( 0.12, 0.3, diffuseColor.r );
		vec3 lit = reflectedLight.indirectDiffuse / max( diffuseColor.rgb, vec3( 1e-3 ) );
		reflectedLight.indirectDiffuse = lit * mix( diffuseColor.rgb, vec3( 0.085, 0.02, 0.018 ) + dot( diffuseColor.rgb, vec3( 0.333 ) ) * vec3( 1.7, 0.7, 0.65 ), flesh );
		reflectedLight.indirectDiffuse *= mix( 1.5, 0.45, smoothstep( 0.008, 0.045, vBehindLips ) );
		reflectedLight.directDiffuse = vec3( 0.0 );
		reflectedLight.directSpecular = vec3( 0.0 );
		reflectedLight.indirectSpecular *= 0.12;
	}`);
  }

  /** Clothes in the colours of whoever wears them (cloth.ts). */
  private dress(shader: THREE.WebGLProgramParametersWithUniforms, name: string): void {
    shader.uniforms.clothKeys = { value: clothKeys(name) };
    shader.uniforms.clothCut = { value: cutOut(name) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float clothCut;
flat varying vec4 vTop;
flat varying vec4 vLegs;
flat varying vec4 vSkin;
flat varying vec4 vHair;
varying vec3 vCloth;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
	vCloth.xy = vec2( -position.x, position.y - 1.29 ) / 0.37 + 0.5;
	float soak = boneTexel( ${SHIFTS_AT} ).w;
	float rain = boneTexel( ${SHIFTS_AT + 1} ).w;
	float tide = boneTexel( ${SHIFTS_AT + 2} ).w;
	float shoulder = smoothstep( 0.6, 1.42, position.y );
	float cuffs = smoothstep( 0.0, 0.09, tide ) * ( 1.0 - smoothstep( tide - 0.08, tide + 0.03, position.y ) );
	vCloth.z = max( soak, max( cuffs, rain * ( 0.27 + 0.62 * shoulder ) ) );
	vTop = boneTexel( ${DYE_AT} );
	vLegs = boneTexel( ${DYE_AT + 1} );
	vSkin = boneTexel( ${DYE_AT + 2} );
	vHair = boneTexel( ${DYE_AT + 3} );
	// The player's shoes share the sleeves' part of the atlas, and the cuffs of his jeans move with the same bones:
	// suppressing the dye by them alone cuts whole triangles out of the jeans.
	int own = int( aBone.x + 0.5 );
	bool foot = own == ${LEGS[0] + 2} || own == ${LEGS[0] + 3} || own == ${LEGS[1] + 2} || own == ${LEGS[1] + 3};
	if ( foot && clothCut > 0.5 && uv.y * 1024.0 >= ${JEANS_EDGE.toFixed(1)} ) vTop.a = -1.0;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${CLOTH_PARS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>${CLOTH_MAP}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${CLOTH_WET}`);
  }

  /** The bodies `c` may have. */
  private listOf(c: Character, local: boolean): readonly string[] {
    let list: readonly string[];
    const sex = isWoman(c) ? 'f' : 'm';
    // The crew of an ambulance or a fire engine: whoever sits in one but the player.
    const kind = c.state === 'inVehicle' ? c.vehicle?.kind : undefined;
    if (local) list = CAST.player;
    else if (c.role === 'player') list = CAST.guest;
    else if (c.comic !== undefined) list = COMIC_CAST[c.comic]!;
    else if (CONTACT_CAST[c.contact]) list = CONTACT_CAST[c.contact]!;
    else if (c.appearance.wear) list = WORK_CAST[c.appearance.wear][sex];
    else if (c.brain?.mechanic) list = ['female_adult_04'];
    else if (c.brain?.windowCook) list = c.brain.windowCook === 'Kit' ? CONTACT_CAST.kit! : ['male_adult_10'];
    else if (c.brain?.elmJob === 'cook') list = ELM_STAFF.cook;
    else if (c.brain?.elmJob === 'tech' || c.brain?.elmJob === 'diner') list = ELM_STAFF.repairer;
    else if (c.brain?.kestrel) {
      const role = c.brain.kestrel;
      list = role === 'barista' ? MOUNTAIN.barista : MOUNTAIN[role === 'host' || role === 'local' ? role : 'trail'][sex];
    } else if (c.role === 'cop' || c.role === 'gang') list = CAST[c.role][sex];
    else if (c.role === 'swat') list = CAST.swat;
    else if (c.role === 'mission') list = MAIL_CAST[c.missionTag] ?? CAST.mission;
    else if (kind === 'ambulance' && c.seat <= 1) list = CAST.medic[sex];
    else if (kind === 'firetruck') list = CAST.fire;
    else if (c.act === 'work') list = CAST.docker[sex];
    else if (c.sit && c.brain?.indoors) list = CLUB_GUESTS[sex];
    else {
      const place = this.placeAt(c.pos.x, c.pos.z);
      list = PEOPLE_AT[place][sex];
      if (place === 'shore' && this.warm && hash(c.id, 8) < 0.16) list = BATHERS[sex];
    }
    return list;
  }

  /**
   * Who `c` is drawn as, his for as long as he is in the world: by role and place, and of those the one whose nearest
   * double is farthest off (then by id). Null until a body for him is loaded.
   */
  private castOf(c: Character, local: boolean): Cast<Person> | null {
    const had = this.cast.get(c);
    // (One who comes back into view, never seen but from afar, may be another now if his double is about.)
    if (had && (had.seen >= NEAR_PIXELS || doubleOf(this.cast, c, had.person).far >= TWINS_WITHIN)) return had;
    const list = this.listOf(c, local);
    const loaded = list.flatMap((n) => this.people.get(n) ?? []);
    const sure = loaded.length >= Math.min(list.length, ENOUGH);
    // (Till his own is here another of the crowd stands in for him.)
    const some = loaded.length || local ? loaded : [...this.people.values()].filter((p) => p.woman === isWoman(c) && !KNOWN.has(p.name));
    // (First those whose skins are on the graphics card: to send one there as it is drawn is a hitch.)
    const lit = some.filter((p) => !p.skins.some((t) => this.skins.includes(t)));
    const from = lit.length ? lit : some;
    const person = castFrom(from, Math.floor(hash(c.id, 7) * from.length), this.cast, c);
    if (!person) return null;
    const cast: Cast<Person> = { person, seen: 0, dye: new Float32Array(DYES * 4) };
    // (In other clothes than his double's, where he has one.)
    dye(c, local, person.name, cast.dye, doubleOf(this.cast, c, person).by?.dye);
    // (While others are still on their way he is not his for good.)
    if (sure) this.cast.set(c, cast);
    return cast;
  }

  begin(dt: number): void {
    this.frame++;
    this.time += dt;
    this.dt = dt;
    this.rows = 0;
    this.now = null;
    for (const p of this.people.values()) for (const b of p.lods) b.n = 0;
  }

  /** Starts `c`; false when he has no body here and CrowdView must draw its own figure. */
  start(c: Character, local: boolean, hold = 0): boolean {
    this.now = null;
    if (!this.motions || !this.people.size || this.rows >= MAX) return false;
    let s = this.states.get(c);
    if (s && this.standsIn(c, s)) s = undefined;
    if (!s) {
      const cast = this.castOf(c, local);
      if (!cast) return false;
      const person = cast.person;
      const manner = this.mannerOf(c, local, person);
      s = {
        person, cast, body: new Body(person.rig, person.woman ? this.motions.f : this.motions.m, c.id, c.appearance.height, manner), dye: cast.dye,
        shapes: shapesOf(person.rig, manner.weight), trunk: trunkFor(person.trunk, manner.weight), headwear: headwearOf(c.id, person.name, this.placeAt(c.pos.x, c.pos.z)), wet: new WetClothes(), frame: -10, time: 0, hold: 0,
      };
      this.states.set(c, s);
    }
    // A pose held in a mirror skips frames on purpose. Advance by the time since that pose, including
    // when he next appears in the main view. Otherwise an unseen character starts fresh as before.
    const missed = s.frame < this.frame - 1;
    const elapsed = this.time - s.time;
    this.fresh = missed && elapsed >= s.hold;
    this.poseDt = missed && !this.fresh ? elapsed : this.dt;
    s.time = this.time;
    s.hold = hold;
    // (The player may have bought new clothes.)
    if (local) dye(c, true, s.person.name, s.dye);
    this.now = s;
    this.posed = this.hasBody = this.hasHead = false;
    Object.assign(this.mien, STILL);
    this.curl = 0;
    for (const l of this.limbs) l.on = false;
    for (const h of this.holds) h.on = false;
    return true;
  }

  /** Somebody else is drawn for one the story names, and his own body is here by now. (A passer-by keeps his stand-in till nobody looks.) */
  private standsIn(c: Character, s: State): boolean {
    if (!isNamed(c) || this.cast.has(c) || s.body.doll) return false;
    const list = this.listOf(c, false);
    return !list.includes(s.person.name) && list.some((n) => this.people.has(n));
  }

  private mannerOf(c: Character, local: boolean, p: Person): Manner {
    if (local) return KAI;
    // (Whom the story names is as he was photographed.)
    const named = isNamed(c);
    return mannerOf(c.id, p.woman, ELDERS.has(p.name), named ? 0 : 1, named ? 0 : p.woman || c.role !== 'civilian' ? 0.75 : 1);
  }

  get posing(): boolean {
    return this.now !== null;
  }

  /** Poses the character begun as `act` says, for CrowdView to bring his arms to what he holds. */
  pose(act: Act, tall: number): Body {
    const s = this.now!;
    act.near = tall >= NEAR_PIXELS;
    s.cast.seen = Math.max(s.cast.seen, tall);
    act.close = tall >= LOD_PIXELS[0];
    Object.assign(act, this.mien);
    s.body.ground = act.near && this.solid ? this.solid.height : null;
    s.body.pose(act, this.poseDt, this.time, this.fresh, this.solid, () => this.fromJoints(s));
    s.frame = this.frame;
    this.posed = true;
    return s.body;
  }

  /** The trunk of the character begun, for straps. */
  get trunk(): Trunk {
    return this.now!.trunk;
  }

  headwear(c: Character): Headwear {
    return this.states.get(c)!.headwear;
  }

  /** Where a hat or the like of `kind` is on the character being posed (headwear.ts). */
  onHead(kind: number, out: THREE.Matrix4): THREE.Matrix4 {
    const s = this.now!;
    return onHead(s.person.skull, kind, s.body.p[HEAD]!, s.body.headTurn(T.q), s.body.k, out);
  }

  /** The same gait phase the animation used, only for a body drawn this frame. */
  stridePhaseOf(c: Character): number | undefined {
    const s = this.states.get(c);
    return s?.frame === this.frame ? s.body.stridePhase : undefined;
  }

  /** Current world-space joints. The next pose overwrites these vectors. */
  jointsOf(c: Character): readonly THREE.Vector3[] | undefined {
    const s = this.states.get(c);
    return s?.frame === this.frame ? s.body.p : undefined;
  }

  /** Where the feet of `c` are drawn in this frame, into `out`: x and z of the left one, then of the right; false when he is not. */
  feetOf(c: Character, out: THREE.Vector4): boolean {
    const p = this.jointsOf(c);
    if (!p) return false;
    const [l, r] = LEGS;
    // (Between the ankle and the ball of the foot.)
    out.set((p[l + 2]!.x + p[l + 3]!.x) / 2, (p[l + 2]!.z + p[l + 3]!.z) / 2, (p[r + 2]!.x + p[r + 3]!.x) / 2, (p[r + 2]!.z + p[r + 3]!.z) / 2);
    return true;
  }

  /** Whether whoever is `tall` pixels high has a face that moves. */
  hasFace(tall: number): boolean {
    return tall >= LOD_PIXELS[0];
  }

  /** Hit from the way (x, z) points: see Body.struck. */
  struck(c: Character, x: number, z: number, force: number, zone: string, kind: string): void {
    this.states.get(c)?.body.struck(x, z, force, zone, kind);
  }

  /** The rider being posed has hand `side` (0 left) closed on the thing at `m` as `grip`, his elbow towards `pole`. */
  hold(side: 0 | 1, m: THREE.Matrix4, grip: Grip, pole: THREE.Vector3): void {
    if (!this.now) return;
    const h = this.holds[side]!;
    h.on = true;
    h.m.copy(m);
    h.grip = grip;
    h.pole.copy(pole);
  }

  /** The back of whoever is being posed bends by `curl` (rad) from his hips up to his chest, which is as CrowdView puts his trunk. */
  bend(curl: number): void {
    this.curl = curl;
  }

  /** A body part CrowdView has put at `m`: the joints it stands for. */
  part(name: string, m: THREE.Matrix4): void {
    const w = this.pending;
    switch (name) {
      case 'torso':
        this.body.copy(m);
        this.hasBody = true;
        break;
      case 'head':
        this.head.copy(m);
        this.hasHead = true;
        break;
      case 'upperArm':
      case 'thigh':
        w.root.setFromMatrixPosition(m);
        w.side.setFromMatrixColumn(m, 0).normalize();
        break;
      case 'forearm':
      case 'shin':
        w.mid.setFromMatrixPosition(m);
        break;
      case 'hand': {
        const l = this.limbs[m.determinant() < 0 ? 1 : 0]!;
        l.on = true;
        l.mid.copy(w.mid);
        l.end.setFromMatrixPosition(m);
        l.side.copy(w.side);
        break;
      }
      case 'shoe': {
        // Which leg: the side of the trunk its hip is on.
        T.a.setFromMatrixPosition(this.body);
        const l = this.limbs[T.b.setFromMatrixColumn(this.body, 0).dot(T.c.subVectors(w.root, T.a)) >= 0 ? 2 : 3]!;
        l.on = true;
        l.mid.copy(w.mid);
        l.end.setFromMatrixPosition(m);
        l.side.copy(w.side);
        m.decompose(T.a, l.q, T.s);
        break;
      }
    }
  }

  /** Draws the character begun: `tall` his height on screen in pixels, `fade` his share of the screen's pixels. */
  finish(c: Character, tall: number, fade: number, shower = 0): void {
    const s = this.now;
    if (!s) return;
    if (!this.posed) {
      if (!this.hasBody) {
        this.now = null;
        return;
      }
      const a = this.act;
      a.mode = 'joints';
      a.x = c.pos.x;
      a.y = c.pos.y;
      a.z = c.pos.z;
      a.yaw = c.heading;
      a.vx = a.vz = 0;
      const b = this.pose(a, tall);
      for (const side of [0, 1] as const) {
        const h = this.holds[side]!;
        if (h.on) b.hold(side, h.m, h.grip, h.pole);
        else b.fingers(side, c.state === 'swimming' ? HAND.open : HAND.relaxed);
      }
    }
    this.now = null;
    const P = s.person;
    P.used = this.time;
    const row = this.rows++;
    s.body.p[HEAD]!.toArray(this.heads, row * 3);
    let level = 0;
    while (level < P.lods.length - 1 && tall < LOD_PIXELS[level]!) level++;
    s.wet.step(c, this.poseDt, shower);
    this.write(s, row, level);
    const b = P.lods[level]!;
    if (b.n >= MAX_EACH) return;
    if (!b.n) b.bounds.makeEmpty();
    for (const joint of s.body.p) b.bounds.expandByPoint(joint);
    b.row[b.n] = row;
    b.fade[b.n] = fade;
    b.n++;
  }

  /** After everybody is posed; (x, z) is where the camera is. */
  end(everyone: readonly Character[], x = 0, z = 0): void {
    this.want(everyone, x, z);
    for (const p of this.people.values()) {
      for (const b of p.lods) {
        b.mesh.visible = b.n > 0;
        b.geometry.instanceCount = b.n;
        if (!b.n) continue;
        // At unit height every vertex is within 0.83 m of its influencing joints,
        // including the reach of fingers and face. Leave room for taller bodies.
        b.bounds.expandByScalar(1.25);
        for (const name of ['aRow', 'instanceFade']) {
          const a = b.geometry.getAttribute(name) as THREE.BufferAttribute;
          a.clearUpdateRanges();
          a.addUpdateRange(0, b.n);
          a.needsUpdate = true;
        }
      }
    }
    if (this.cast.size > everyone.length) {
      const here = new Set(everyone);
      for (const c of this.cast.keys()) if (!here.has(c)) this.cast.delete(c);
    }
    // (Someone lying stays as he lies while nobody looks.)
    for (const [c, s] of this.states) if (s.frame < this.frame && (c.removed || (!s.body.doll && s.frame < this.frame - 120))) this.states.delete(c);
    if (this.rows) {
      const end = this.rows * TEXELS * 4;
      this.bones.clearUpdateRanges();
      for (let at = 0; at < end; at += WIDTH * 4) this.bones.addUpdateRange(at, Math.min(WIDTH * 4, end - at));
      this.bones.needsUpdate = true;
    }
  }

  reset(): void {
    this.states.clear();
  }

  /** The bones of `s` into his row: each the matrix from where the body rests to where it is. */
  private write(s: State, row: number, level: number): void {
    const { rig, at: person } = s.person;
    const { q, p, k, eyes, hands } = s.body;
    let o = row * TEXELS * 4;
    const start = o;
    for (let b = 0; b < N; b++) o = this.bone(T.q.copy(q[b]!).multiply(rig.restInv[b]!), rig.restP[b]!, p[b]!, k, o, s.shapes[b]);
    const d = this.data;
    if (level === 0) {
      const head = s.body.headTurn(T.head);
      const base = rig.restP[HEAD]!;
      const at = (p0: THREE.Vector3) => T.a.subVectors(p0, base).multiplyScalar(k).applyQuaternion(head).add(p[HEAD]!);
      for (let e = 0; e < 2; e++) {
        const pivot = rig.restP[FACE_AT + e]!;
        T.e.set(-eyes.pitch, eyes.yaw, 0, 'YXZ');
        o = this.bone(T.q.copy(head).multiply(T.r.setFromEuler(T.e)), pivot, at(pivot), k, o);
      }
      for (const [e, upper] of LIDS) {
        // About the middle of the eye; the upper lid follows a look up or down.
        const pivot = rig.restP[FACE_AT + e]!;
        T.e.set(upper > 0 ? lidTurn(eyes.blink, -eyes.pitch) - WIDE_LID * eyes.wide : -LOWER_LID * (eyes.blink - 0.5 * eyes.wide), 0, 0);
        o = this.bone(T.q.copy(head).multiply(T.r.setFromEuler(T.e)), pivot, at(pivot), k, o);
      }
      const jaw = rig.restP[JAW_AT]!;
      T.e.set(JAW * eyes.jaw, 0, 0);
      o = this.bone(T.q.copy(head).multiply(T.r.setFromEuler(T.e)), jaw, at(jaw), k, o);
      for (const v of s.body.soft) {
        T.a.copy(v).multiplyScalar(k).applyQuaternion(head).toArray(d, o);
        o += 4;
      }
    }
    // Facial offsets occupy xyz. Their spare w components are also present on the distant rigs.
    const wet = start + SHIFTS_AT * 4;
    d[wet + 3] = s.wet.soaked;
    d[wet + 7] = s.wet.rain;
    d[wet + 11] = s.wet.line;
    o = start + HANDS_AT * 4;
    for (const h of hands) {
      d[o++] = h.pose;
      d[o++] = h.from;
      d[o++] = h.t;
      d[o++] = person;
    }
    d.set(s.dye, o);
  }

  /** The matrix that turns by `turn` about `pivot` and puts that at `to`, at height `k`, as three rows from float `o` on; `shape` stretches what it carries first. */
  private bone(turn: THREE.Quaternion, pivot: THREE.Vector3, to: THREE.Vector3, k: number, o: number, shape: THREE.Matrix3 | null = null): number {
    const d = this.data;
    const e = T.m.makeRotationFromQuaternion(turn).elements;
    const g = shape?.elements;
    for (let i = 0; i < 3; i++) {
      let x = e[i]! * k;
      let y = e[4 + i]! * k;
      let z = e[8 + i]! * k;
      if (g) {
        const [a, b, c] = [x, y, z];
        x = a * g[0]! + b * g[1]! + c * g[2]!;
        y = a * g[3]! + b * g[4]! + c * g[5]!;
        z = a * g[6]! + b * g[7]! + c * g[8]!;
      }
      d[o++] = x;
      d[o++] = y;
      d[o++] = z;
      d[o++] = (i === 0 ? to.x : i === 1 ? to.y : to.z) - (x * pivot.x + y * pivot.y + z * pivot.z);
    }
    return o;
  }

  /** The bones of `s` as CrowdView's joints have them. */
  private fromJoints(s: State): void {
    const { rig } = s.person;
    const { q, p, k } = s.body;
    const body = T.body;
    this.body.decompose(p[PELVIS]!, body, T.s);
    const up = T.up.set(0, 1, 0).applyQuaternion(body);
    // His own hips, a little higher or lower than the simulation's.
    p[PELVIS]!.addScaledVector(up, (rig.restP[PELVIS]!.y - SKELETON.hipY) * k);
    for (const b of [PELVIS, SPINE, SPINE1, CHEST, ...CLAVICLES]) {
      q[b]!.copy(body);
      const back = b === PELVIS ? 1 : b === SPINE ? 0.62 : b === SPINE1 ? 0.28 : 0;
      if (this.curl && back) q[b]!.multiply(T.r.setFromAxisAngle(X, -this.curl * back));
      q[b]!.multiply(rig.restQ[b]!);
    }
    if (this.hasHead) this.head.decompose(T.a, T.head, T.s);
    else T.head.copy(body);
    q[HEAD]!.copy(T.head).multiply(rig.restQ[HEAD]!);
    q[NECK]!.copy(body).slerp(T.head, 0.4).multiply(rig.restQ[NECK]!);
    // Limbs nobody put hang as they rest.
    for (const root of [...ARMS, ...LEGS]) for (let b = root; b < root + (root < LEGS[0] ? 3 : 4); b++) q[b]!.copy(body).multiply(rig.restQ[b]!);
    chain(rig, k, q, p);
    for (const i of [0, 1] as const) {
      const l = this.limbs[i]!;
      if (!l.on) continue;
      // The wrist, the palm's middle on the hand put.
      T.target.subVectors(l.mid, l.end).normalize().multiplyScalar(PALM * k).add(l.end);
      s.body.reach(i, T.target, T.c.subVectors(l.mid, p[ARMS[i]]!), null);
    }
    LEGS.forEach((root, i) => {
      const l = this.limbs[i + 2]!;
      if (!l.on) return;
      const hip = p[root]!;
      T.target.set(0, (rig.ankle - SKELETON.ankleY) * k, 0).applyQuaternion(l.q).add(l.end);
      middle(hip, T.target, T.c.subVectors(l.mid, hip), rig.length.get(root)! * k, rig.length.get(root + 1)! * k, T.mid, T.hinge);
      limbFrame(T.a.subVectors(T.mid, hip), l.side, q[root]!).multiply(rig.limb.get(root)!);
      limbFrame(T.a.subVectors(T.target, T.mid), l.side, q[root + 1]!).multiply(rig.limb.get(root + 1)!);
      q[root + 2]!.copy(l.q).multiply(rig.restQ[root + 2]!);
      q[root + 3]!.copy(l.q).multiply(rig.restQ[root + 3]!);
    });
  }
}

/** Where straps lie on somebody of `weight` (manner.ts, shapesOf: as his chest is stretched). */
function trunkFor(t: Trunk, weight: number): Trunk {
  const w = weight > 0 ? weight : weight * 0.38;
  return { ...t, back: t.back * (1 + 0.18 * w), front: t.front * (1 + 0.18 * w), side: t.side * (1 + 0.12 * w) };
}

/** How far an upper lid is turned down (rad): shut by `blink`, and with the eye as it looks down. */
function lidTurn(blink: number, down: number): number {
  return Math.max(LID * blink, clamp(down * 0.7, -0.1, 0.25));
}
