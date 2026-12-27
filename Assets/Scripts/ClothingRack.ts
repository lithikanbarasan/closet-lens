import {GarmentPanel, HOOK_HEIGHT_CM} from "./GarmentPanel"
import {buildStripMesh, tinted} from "./StripMesh"

const RAIL_OVERHANG_CM = 12
const RAIL_END_LENGTH_CM = 1.5
// Stacked from back to front, light on dark, so a flat bar looks like a round brass tube.
const RAIL_LAYERS = [
  {thickness: 1.8, height: 0, color: new vec4(0.62, 0.42, 0.16, 1)},
  {thickness: 1.2, height: 0.15, color: new vec4(0.9, 0.67, 0.3, 1)},
  {thickness: 0.35, height: 0.4, color: new vec4(1, 0.93, 0.72, 1)}
]
const RAIL_LAYER_GAP_CM = 0.05

// Tops hang turned to the side, like in a store, so more of them fit.
const HANGING_TURN_DEGREES = 70
// Far enough forward to clear the tops hanging on either side.
const FACING_FORWARD_CM = 45
// How much of the space between tops can be pinched. The gap keeps neighbors apart.
const PINCHABLE_FRACTION = 0.7
// High enough to clear the hook of the top facing you.
const NAME_ABOVE_RAIL_CM = 14

const SWING_SPEED = 9
const SWING_FADE = 2.6
const PUT_BACK_SWING_DEGREES = 10
const NEIGHBOR_SWING_DEGREES = 5
const LET_GO_TWIST_DEGREES = 12

// The top facing you is the closest thing, even next to one being compared.
const FACING_DRAW_ORDER = 100
const PICKED_UP_DRAW_ORDER = 50

/** A top rocking on its hanger. Sway tips it along the rail, twist turns it. */
type Swing = {
  sway: number
  twist: number
  elapsed: number
}

/**
 * Hangs listings on a rail. Point at one and it turns to face you, pull it off
 * to use it somewhere else, and putBack() returns it to its own spot.
 *
 * The rail starts at this object and runs to the right.
 */
@component
export class ClothingRack extends BaseScriptComponent {
  @input
  @hint("Tops to hang, from left to right")
  listings: GarmentPanel[]

  @input
  @hint("Distance between the first and last top")
  widthCm: number = 60

  @input
  @hint("Material for the rail")
  material: Material

  @input
  @hint("Text that names the top being pointed at")
  nameLabel: Text

  @input
  @hint("The camera, so tops can come toward whoever is looking")
  viewer: SceneObject

  private hanging: Set<GarmentPanel> = new Set()
  private facing: GarmentPanel | null = null
  private swings: Map<GarmentPanel, Swing> = new Map()

  onAwake() {
    this.buildRail()
    this.createEvent("OnStartEvent").bind(() => this.onStart())
    this.createEvent("UpdateEvent").bind(() => this.updateSwings())
  }

  private onStart() {
    const labelTransform = this.nameLabel.getTransform()
    labelTransform.setWorldPosition(this.toWorld(new vec3(this.widthCm / 2, NAME_ABOVE_RAIL_CM, 0)))
    labelTransform.setWorldRotation(this.getTransform().getWorldRotation())
    this.nameLabel.text = ""

    for (const listing of this.listings) {
      this.placeOnRail(listing, 0, 0)
      this.hang(listing)

      listing.interactable.onHoverEnter.add(() => this.face(listing))
      listing.interactable.onHoverExit.add(() => this.turnAway(listing))
      listing.manipulation.onManipulationStart.add(() => this.takeOff(listing))
    }
  }

  /** Sends a top back to its own spot on the rail. */
  putBack(listing: GarmentPanel) {
    this.hang(listing)
    this.returnToSpot(listing, () => {
      this.swing(listing, PUT_BACK_SWING_DEGREES, PUT_BACK_SWING_DEGREES)
      this.swingNeighbors(listing)
    })
  }

  private hang(listing: GarmentPanel) {
    this.hanging.add(listing)
    listing.setDrawOrder(this.hangingDrawOrder(listing))
    listing.setOnHanger(true, this.spacing * PINCHABLE_FRACTION)
  }

  private takeOff(listing: GarmentPanel) {
    this.hanging.delete(listing)
    this.swings.delete(listing)
    this.facing = null
    this.nameLabel.text = ""
    listing.stopGlide()
    listing.setDrawOrder(PICKED_UP_DRAW_ORDER)
    listing.setOnHanger(false, this.spacing * PINCHABLE_FRACTION)
    this.swingNeighbors(listing)
  }

  private face(listing: GarmentPanel) {
    if (!this.hanging.has(listing)) {
      return
    }
    this.facing = listing
    this.swings.delete(listing)
    this.nameLabel.text = listing.displayName
    listing.setDrawOrder(FACING_DRAW_ORDER)
    listing.setTagVisible(true)
    // Straight toward the viewer, so it doesn't slide in front of its neighbors.
    const spot = this.spotFor(listing).position
    const towardViewer = this.viewer.getTransform().getWorldPosition().sub(spot).normalize()
    listing.glideTo(spot.add(towardViewer.uniformScale(FACING_FORWARD_CM)), this.getTransform().getWorldRotation())
  }

  private turnAway(listing: GarmentPanel) {
    if (!this.hanging.has(listing)) {
      return
    }
    if (this.facing === listing) {
      this.facing = null
      this.nameLabel.text = ""
    }
    listing.setTagVisible(false)
    // Only a twist, since swaying could carry it back under the pointer.
    this.returnToSpot(listing, () => this.swing(listing, 0, LET_GO_TWIST_DEGREES))
  }

  private returnToSpot(listing: GarmentPanel, onDone: () => void) {
    const spot = this.spotFor(listing)
    listing.setDrawOrder(this.hangingDrawOrder(listing))
    listing.glideTo(spot.position, spot.rotation, onDone)
  }

  private swing(listing: GarmentPanel, sway: number, twist: number) {
    this.swings.set(listing, {sway, twist, elapsed: 0})
  }

  /** Taking a top or putting one back bumps the ones beside it. */
  private swingNeighbors(listing: GarmentPanel) {
    const index = this.listings.indexOf(listing)
    for (const side of [-1, 1]) {
      const neighbor = this.listings[index + side]
      if (neighbor && this.hanging.has(neighbor) && neighbor !== this.facing && !neighbor.isGliding) {
        this.swing(neighbor, side * NEIGHBOR_SWING_DEGREES, side * NEIGHBOR_SWING_DEGREES)
      }
    }
  }

  private updateSwings() {
    for (const [listing, swing] of Array.from(this.swings)) {
      swing.elapsed += getDeltaTime()
      const strength = Math.exp(-SWING_FADE * swing.elapsed)
      if (strength < 0.02) {
        this.swings.delete(listing)
        this.placeOnRail(listing, 0, 0)
        continue
      }
      const phase = strength * Math.sin(SWING_SPEED * swing.elapsed)
      this.placeOnRail(listing, swing.sway * phase, swing.twist * phase)
    }
  }

  private placeOnRail(listing: GarmentPanel, sway: number, twist: number) {
    const spot = this.spotFor(listing, sway, twist)
    listing.getTransform().setWorldPosition(spot.position)
    listing.getTransform().setWorldRotation(spot.rotation)
  }

  /** Turned this way, each top is in front of the one to its right. */
  private hangingDrawOrder(listing: GarmentPanel): number {
    return this.listings.length - this.listings.indexOf(listing)
  }

  private get spacing(): number {
    return this.widthCm / Math.max(this.listings.length - 1, 1)
  }

  /** Where a top hangs, tipped and turned around its hook by some degrees. */
  private spotFor(listing: GarmentPanel, sway: number = 0, twist: number = 0): {position: vec3; rotation: quat} {
    const hook = new vec3(this.listings.indexOf(listing) * this.spacing, 0, 0)
    // Garments pivot at their middles, so measure down past the shoulders.
    const drop = new vec3(0, -HOOK_HEIGHT_CM - listing.shoulderHeightCm, 0)
    const tip = quat.angleAxis(sway * MathUtils.DegToRad, vec3.forward())
    const turn = quat.angleAxis((twist - HANGING_TURN_DEGREES) * MathUtils.DegToRad, vec3.up())
    return {
      position: this.toWorld(hook.add(tip.multiplyVec3(drop))),
      rotation: this.getTransform().getWorldRotation().multiply(tip).multiply(turn)
    }
  }

  private toWorld(local: vec3): vec3 {
    return this.getTransform().getWorldTransform().multiplyPoint(local)
  }

  private buildRail() {
    const left = -RAIL_OVERHANG_CM
    const right = this.widthCm + RAIL_OVERHANG_CM

    RAIL_LAYERS.forEach(({thickness, height, color}, i) => {
      const layer = global.scene.createSceneObject("Rail")
      layer.setParent(this.getSceneObject())
      layer.getTransform().setLocalPosition(new vec3(0, height, i * RAIL_LAYER_GAP_CM))
      layer.getTransform().setLocalRotation(quat.quatIdentity())

      const visual = layer.createComponent("Component.RenderMeshVisual")
      visual.mesh = buildStripMesh([[new vec2(left, 0), new vec2(right, 0)]], thickness)
      visual.mainMaterial = tinted(this.material, color)
      visual.setRenderOrder(i)

      // A wider cap on each end.
      const caps = layer.createComponent("Component.RenderMeshVisual")
      caps.mesh = buildStripMesh(
        [left, right].map((x): [vec2, vec2] => [new vec2(x, 0), new vec2(x + Math.sign(x) * RAIL_END_LENGTH_CM, 0)]),
        thickness * 1.7
      )
      caps.mainMaterial = visual.mainMaterial
      caps.setRenderOrder(i)
    })
  }
}
