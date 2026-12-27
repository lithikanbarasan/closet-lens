import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {ClothingRack} from "./ClothingRack"
import {describeFit} from "./FitComparison"
import {GarmentPanel} from "./GarmentPanel"

// How close (in cm) the listing has to be dropped to snap onto your top.
// Depth is more forgiving because it's harder to judge by eye.
const SNAP_SIDEWAYS_CM = 30
const SNAP_DEPTH_CM = 80

// Sits just behind your outline so the outline stays visible on top.
const BEHIND_CM = 1
const LABEL_GAP_CM = 8

// The invisible box around the name that can be pinched to switch tops.
const SWITCH_SIZE_CM = new vec3(70, 16, 4)
const SWITCH_GAP_CM = 12

/**
 * Picking up a listing brings out your own top of the same fit, since a tank
 * only tells you something next to another tank. Drop the listing on it and
 * they line up at the shoulders, then a label says how the two differ.
 * Pinch the name above your top to compare against a different one.
 *
 * Dropping a listing anywhere else, or dropping another one on your top, sends
 * it back to the rack.
 */
@component
export class CompareController extends BaseScriptComponent {
  @input
  @hint("Where the listings hang")
  rack: ClothingRack

  @input
  @hint("Tops you own that already fit, all in the same spot")
  myTops: GarmentPanel[]

  @input
  @hint("Text that shows the differences")
  label: Text

  @input
  @hint("Text above your top that says which one it is")
  nameLabel: Text

  private mine: GarmentPanel
  /** The listing that's lined up on my top, or on its way there. */
  private compared: GarmentPanel | null = null

  onAwake() {
    this.createEvent("OnStartEvent").bind(() => this.onStart())
  }

  private onStart() {
    this.hideDifferences()
    this.makeNameSwitchTops()
    this.showMine(this.matchFor(this.rack.listings[0]) ?? this.myTops[0])

    for (const listing of this.rack.listings) {
      listing.manipulation.onManipulationStart.add(() => this.pickUp(listing))
      listing.manipulation.onManipulationEnd.add(() => this.drop(listing))
    }
  }

  private pickUp(listing: GarmentPanel) {
    if (listing === this.compared) {
      // Keep whichever top is showing, in case it was picked by hand.
      this.compared = null
      this.hideDifferences()
    } else if (!this.compared) {
      this.showMine(this.matchFor(listing) ?? this.mine)
    }
  }

  private drop(listing: GarmentPanel) {
    if (!this.isOverMine(listing)) {
      this.rack.putBack(listing)
      return
    }
    if (this.compared) {
      // My top was taken when this was picked up, so it hasn't been matched yet.
      this.rack.putBack(this.compared)
      this.showMine(this.matchFor(listing) ?? this.mine)
    }
    this.compare(listing)
  }

  private matchFor(listing: GarmentPanel): GarmentPanel | undefined {
    return this.myTops.find((top) => top.fit === listing.fit)
  }

  private showMine(top: GarmentPanel) {
    this.mine = top
    for (const other of this.myTops) {
      other.getSceneObject().enabled = other === top
    }

    this.nameLabel.text = `${top.displayName}\nPinch to switch`
    this.placeLabel(this.nameLabel, top.shoulderHeightCm + SWITCH_GAP_CM)
  }

  private makeNameSwitchTops() {
    const obj = this.nameLabel.getSceneObject()
    const box = Shape.createBoxShape()
    box.size = SWITCH_SIZE_CM
    const collider = obj.createComponent("Physics.ColliderComponent")
    collider.shape = box

    const interactable = obj.createComponent(Interactable.getTypeName()) as Interactable
    interactable.onTriggerEnd.add(() => this.switchTop())
  }

  private switchTop() {
    const next = (this.myTops.indexOf(this.mine) + 1) % this.myTops.length
    this.showMine(this.myTops[next])
    if (this.compared) {
      // Each top is a different length, so line the shoulders up again.
      this.compare(this.compared)
    }
  }

  private isOverMine(listing: GarmentPanel): boolean {
    // Measured from my top's point of view, so it still works if it's turned.
    const toMine = this.mine.getTransform().getInvertedWorldTransform()
    const offset = toMine.multiplyPoint(listing.getTransform().getWorldPosition())
    return (
      Math.abs(offset.x) < SNAP_SIDEWAYS_CM &&
      Math.abs(offset.y) < SNAP_SIDEWAYS_CM &&
      Math.abs(offset.z) < SNAP_DEPTH_CM
    )
  }

  private compare(listing: GarmentPanel) {
    this.hideDifferences()
    this.compared = listing

    const mine = this.mine.getTransform()
    // The garments pivot at their middles, so lengths matter when lining up shoulders.
    const drop = this.mine.shoulderHeightCm - listing.shoulderHeightCm
    const target = mine.getWorldTransform().multiplyPoint(new vec3(0, drop, -BEHIND_CM))
    listing.glideTo(target, mine.getWorldRotation(), () => this.showDifferences(listing))
  }

  private showDifferences(listing: GarmentPanel) {
    const bothTanksOrBothTees = listing.isTank === this.mine.isTank
    this.label.text = describeFit(listing.measurements, this.mine.measurements, bothTanksOrBothTees).join("\n")

    // Hang the label under whichever garment reaches lower.
    const longest = Math.max(this.mine.shoulderHeightCm, listing.shoulderHeightCm) * 2
    this.placeLabel(this.label, this.mine.shoulderHeightCm - longest - LABEL_GAP_CM)
    this.label.getSceneObject().enabled = true
  }

  private hideDifferences() {
    this.label.getSceneObject().enabled = false
  }

  /** Centers a label on my top, at a height measured from the middle of it. */
  private placeLabel(label: Text, height: number) {
    const mine = this.mine.getTransform()
    const transform = label.getTransform()
    transform.setWorldPosition(mine.getWorldTransform().multiplyPoint(new vec3(0, height, 0)))
    transform.setWorldRotation(mine.getWorldRotation())
  }
}
