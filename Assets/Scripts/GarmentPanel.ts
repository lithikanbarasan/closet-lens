import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {InteractableManipulation} from "InteractionKit.lspkg/Components/Interaction/InteractableManipulation/InteractableManipulation"
import {Measurements} from "./FitComparison"
import {GARMENT_SHAPES, GarmentShape} from "./GarmentShapes"
import {buildStripMesh, connect, tinted} from "./StripMesh"

/**
 * Shows a top at its real-life size from the measurements a seller lists,
 * either as its photo or as an outline traced from the photo.
 *
 * Lens Studio measures the world in centimeters, so once inches are converted
 * to cm, a 20 inch chest is exactly 50.8 units wide in the room.
 *
 * It can be pinched, moved, and turned, but never resized: the size on screen
 * always has to match the real garment.
 */
const CM_PER_INCH = 2.54

// Fabric is flat, but a paper-thin target is hard to grab from an angle.
const GRAB_DEPTH_CM = 4
const OUTLINE_THICKNESS_CM = 1.2
// Keeps the hover outline from flickering against the photo.
const HOVER_OUTLINE_FORWARD_CM = 0.5
const DARK_FABRIC_OUTLINE = new vec4(0.75, 0.75, 0.75, 1)

const HANGER_BEHIND_CM = 0.5
const HANGER_NECK_CM = 1.2
const WOOD_THICKNESS_CM = 1.4
const WOOD = new vec4(0.62, 0.36, 0.16, 1)
const HOOK_THICKNESS_CM = 0.6
const BRASS = new vec4(1, 0.8, 0.42, 1)
const HOOK_RADIUS_CM = 1.7
/** From the shoulders up to the middle of the hook, where the rail goes. */
export const HOOK_HEIGHT_CM = 9

const TAG_TEXT_SIZE = 150
const TAG_MARGIN_CM = 1.4
const TAG_CORNER_CM = 1.6
const TAG_ABOVE_HEM_CM = 7
const TAG_FROM_SIDE_CM = 10
const TAG_FORWARD_CM = 1
// Yellow stands out on every top, and Specs can show it since it's bright.
const TAG_COLOR = new vec4(1, 0.84, 0.2, 1)
const TAG_TEXT_COLOR = new vec4(0.05, 0.05, 0.05, 1)

const GLIDE_SECONDS = 0.25

/** A move in progress, eased from one place to another. */
type Glide = {
  from: vec3
  fromRotation: quat
  to: vec3
  toRotation: quat
  elapsed: number
  onDone: () => void
}

@component
export class GarmentPanel extends BaseScriptComponent {
  @input
  @hint("What to call it in the Lens")
  displayName: string = "Top"

  @input
  @widget(new ComboBoxWidget([new ComboBoxItem("Fitted", "fitted"), new ComboBoxItem("Baggy", "baggy"), new ComboBoxItem("Tank", "tank")]))
  @hint("Listings are compared against your own top with the same fit")
  fit: string = "fitted"

  @input
  @hint("Armpit to armpit, laid flat (inches)")
  pitToPitIn: number = 20

  @input
  @hint("Shoulder seam to shoulder seam (inches)")
  shoulderIn: number = 17

  @input
  @hint("Top of shoulder to hem (inches)")
  lengthIn: number = 26

  @input
  @hint("Size on the seller's label, like XS")
  sizeLabel: string = ""

  @input
  @hint("Asking price in dollars. Listings with a size show both on a tag")
  priceUsd: number = 0

  @input
  @hint("Name of the traced silhouette in GarmentShapes")
  shapeName: string = "kith"

  @input
  @hint("Material for the outline")
  material: Material

  @input("vec4", "{1.0, 0.62, 0.74, 1.0}")
  @widget(new ColorWidget())
  @hint("Outline color")
  color: vec4

  @input
  @hint("Draw only the outline, so another garment can be seen through it")
  outlineOnly: boolean = false

  @input
  @allowUndefined
  @hint("Cutout photo with a see-through background")
  photo: Texture

  @input
  @allowUndefined
  @hint("Material for the photo")
  photoMaterial: Material

  @input
  @hint("Specs can only add light, so black fabric is see-through. This keeps an outline around it")
  darkFabric: boolean = false

  @input
  @hint("Whether this garment can be pinched and moved")
  grabbable: boolean = true

  /** Null when the garment isn't grabbable. */
  manipulation: InteractableManipulation | null = null
  interactable: Interactable | null = null

  private collider: ColliderComponent | null = null
  private hanger: SceneObject | null = null
  private tag: SceneObject | null = null
  private visuals: BaseMeshVisual[] = []
  private photoWidthCm: number = 0
  private glide: Glide | null = null

  get measurements(): Measurements {
    return {pitToPit: this.pitToPitIn, shoulder: this.shoulderIn, length: this.lengthIn}
  }

  get isTank(): boolean {
    return this.fit === "tank"
  }

  /** Distance from the middle of the garment up to the top of the shoulders. */
  get shoulderHeightCm(): number {
    return (this.lengthIn * CM_PER_INCH) / 2
  }

  onAwake() {
    this.build()
    this.createEvent("UpdateEvent").bind(() => this.updateGlide())
  }

  /** Eases to a place in the world. Starting a new glide replaces the current one. */
  glideTo(to: vec3, toRotation: quat, onDone: () => void = () => {}) {
    const transform = this.getTransform()
    this.glide = {
      from: transform.getWorldPosition(),
      fromRotation: transform.getWorldRotation(),
      to,
      toRotation,
      elapsed: 0,
      onDone
    }
  }

  get isGliding(): boolean {
    return this.glide !== null
  }

  stopGlide() {
    this.glide = null
  }

  setTagVisible(visible: boolean) {
    if (this.tag) {
      this.tag.enabled = visible
    }
  }

  /** Garments with a higher number are drawn on top. */
  setDrawOrder(order: number) {
    // Spread out, so a garment's hanger, photo and outline all stay between its neighbors'.
    this.visuals.forEach((visual, i) => visual.setRenderOrder(order * this.visuals.length + i))
  }

  /**
   * On a hanger, only a narrow column can be pinched. Otherwise a wide top that
   * turned to face you would block the ones hanging next to it.
   */
  setOnHanger(onHanger: boolean, columnWidthCm: number) {
    this.hanger.enabled = onHanger
    this.setTagVisible(!onHanger)
    if (onHanger) {
      // Round, so it covers the same width however the garment is turned.
      const column = Shape.createCylinderShape()
      column.axis = Axis.Y
      column.length = this.lengthIn * CM_PER_INCH
      column.radius = columnWidthCm / 2
      this.collider.shape = column
    } else {
      this.collider.shape = this.fullSizeShape()
    }
  }

  private fullSizeShape(): Shape {
    const box = Shape.createBoxShape()
    box.size = new vec3(this.photoWidthCm, this.lengthIn * CM_PER_INCH, GRAB_DEPTH_CM)
    return box
  }

  private updateGlide() {
    const glide = this.glide
    if (!glide) {
      return
    }

    glide.elapsed += getDeltaTime()
    const t = Math.min(glide.elapsed / GLIDE_SECONDS, 1)
    const eased = 1 - Math.pow(1 - t, 3)

    const transform = this.getTransform()
    transform.setWorldPosition(vec3.lerp(glide.from, glide.to, eased))
    transform.setWorldRotation(quat.slerp(glide.fromRotation, glide.toRotation, eased))

    if (t === 1) {
      this.glide = null
      glide.onDone()
    }
  }

  private build() {
    const shape = GARMENT_SHAPES[this.shapeName]
    if (!shape) {
      throw new Error(`No garment shape named "${this.shapeName}"`)
    }

    this.photoWidthCm = shape.photoWidth * this.pitToPitIn * CM_PER_INCH

    const outlineObject = this.addChild("Outline")
    const outlineMaterial = tinted(this.material, this.color)

    if (!this.outlineOnly) {
      this.hanger = this.addChild("Hanger")
      this.hanger.getTransform().setLocalPosition(new vec3(0, this.shoulderHeightCm, -HANGER_BEHIND_CM))
      this.hanger.enabled = false
      this.addVisual(this.hanger, this.buildHookMesh(), tinted(this.material, BRASS))
      this.addVisual(this.hanger, this.buildHangerArmsMesh(), tinted(this.material, WOOD))

      const photoMaterial = this.photoMaterial.clone()
      photoMaterial.mainPass.baseTex = this.photo
      photoMaterial.mainPass.twoSided = true
      this.addVisual(this.getSceneObject(), this.buildPhotoMesh(), photoMaterial)

      outlineObject.getTransform().setLocalPosition(new vec3(0, 0, HOVER_OUTLINE_FORWARD_CM))
    }
    // After the photo, so it's drawn over it.
    this.addVisual(outlineObject, this.buildOutlineMesh(shape), outlineMaterial)

    if (this.sizeLabel) {
      this.addTag()
    }

    const setHighlighted = (highlighted: boolean) => {
      outlineObject.enabled = this.outlineOnly || this.darkFabric || highlighted
      outlineMaterial.mainPass.baseColor =
        this.outlineOnly || highlighted ? this.color : DARK_FABRIC_OUTLINE
    }
    setHighlighted(false)

    if (this.grabbable) {
      this.makeGrabbable(setHighlighted)
    }
  }

  private addVisual(obj: SceneObject, mesh: RenderMesh, material: Material) {
    const visual = obj.createComponent("Component.RenderMeshVisual")
    visual.mesh = mesh
    visual.mainMaterial = material
    this.visuals.push(visual)
  }

  /** The size and price, like on a resale listing. */
  private addTag() {
    this.tag = this.addChild("Tag")
    // Toward one side of the hem, so it stays off the print on the chest.
    this.tag
      .getTransform()
      .setLocalPosition(
        new vec3(
          (this.pitToPitIn * CM_PER_INCH) / 2 - TAG_FROM_SIDE_CM,
          TAG_ABOVE_HEM_CM - this.shoulderHeightCm,
          TAG_FORWARD_CM
        )
      )

    const text = this.tag.createComponent("Component.Text")
    text.text = `${this.sizeLabel}  $${this.priceUsd}`
    text.size = TAG_TEXT_SIZE
    // Grows inward from the side of the top, however long the size is.
    text.horizontalAlignment = HorizontalAlignment.Right
    text.textFill.color = TAG_TEXT_COLOR
    text.backgroundSettings.enabled = true
    text.backgroundSettings.fill.color = TAG_COLOR
    text.backgroundSettings.cornerRadius = TAG_CORNER_CM
    text.backgroundSettings.margins = Rect.create(TAG_MARGIN_CM, TAG_MARGIN_CM, TAG_MARGIN_CM, TAG_MARGIN_CM)
    this.visuals.push(text)
    this.tag.enabled = false
  }

  private addChild(name: string): SceneObject {
    const child = global.scene.createSceneObject(name)
    child.setParent(this.getSceneObject())
    return child
  }

  private makeGrabbable(setHighlighted: (highlighted: boolean) => void) {
    const obj = this.getSceneObject()

    // The collider is the invisible box that pinches are tested against.
    const collider = obj.createComponent("Physics.ColliderComponent")
    collider.shape = this.fullSizeShape()
    this.collider = collider

    const interactable = obj.createComponent(Interactable.getTypeName()) as Interactable
    const manipulation = obj.createComponent(InteractableManipulation.getTypeName()) as InteractableManipulation
    // Two-handed resizing is on by default. It would make the measurements a lie.
    manipulation.setCanScale(false)
    this.manipulation = manipulation
    this.interactable = interactable

    interactable.onHoverEnter.add(() => setHighlighted(true))
    interactable.onHoverExit.add(() => setHighlighted(false))
  }

  /** A flat rectangle for the photo, stretched to the listed measurements. */
  private buildPhotoMesh(): RenderMesh {
    const builder = new MeshBuilder([
      {name: "position", components: 3},
      {name: "normal", components: 3},
      {name: "texture0", components: 2}
    ])
    builder.topology = MeshTopology.Triangles
    builder.indexType = MeshIndexType.UInt16

    const x = this.photoWidthCm / 2
    const y = this.shoulderHeightCm
    builder.appendVerticesInterleaved([-x, -y, 0, 0, 0, 1, 0, 0])
    builder.appendVerticesInterleaved([x, -y, 0, 0, 0, 1, 1, 0])
    builder.appendVerticesInterleaved([x, y, 0, 0, 0, 1, 1, 1])
    builder.appendVerticesInterleaved([-x, y, 0, 0, 0, 1, 0, 1])
    builder.appendIndices([0, 1, 2, 0, 2, 3])
    builder.updateMesh()
    return builder.getMesh()
  }

  private buildOutlineMesh(shape: GarmentShape): RenderMesh {
    const points = shape.outline.map(
      ([x, y]) =>
        new vec2(x * this.pitToPitIn * CM_PER_INCH, this.shoulderHeightCm - y * this.lengthIn * CM_PER_INCH)
    )
    const edges = points.map((point, i): [vec2, vec2] => [point, points[(i + 1) % points.length]])
    return buildStripMesh(edges, OUTLINE_THICKNESS_CM)
  }

  /** The wooden part. It slopes down to just inside the shoulders. */
  private buildHangerArmsMesh(): RenderMesh {
    const reach = this.shoulderIn * CM_PER_INCH * 0.4
    const right = [new vec2(0, HANGER_NECK_CM), new vec2(reach * 0.35, 0.5), new vec2(reach * 0.7, -1.2), new vec2(reach, -4)]
    const left = right.map((point) => new vec2(-point.x, point.y))
    return buildStripMesh([...connect(right), ...connect(left)], WOOD_THICKNESS_CM)
  }

  /** A stem that curls around the rail. */
  private buildHookMesh(): RenderMesh {
    const points = [new vec2(0, HANGER_NECK_CM)]
    for (let degrees = -90; degrees <= 190; degrees += 20) {
      const angle = degrees * MathUtils.DegToRad
      points.push(new vec2(Math.cos(angle) * HOOK_RADIUS_CM, HOOK_HEIGHT_CM + Math.sin(angle) * HOOK_RADIUS_CM))
    }
    return buildStripMesh(connect(points), HOOK_THICKNESS_CM)
  }
}
