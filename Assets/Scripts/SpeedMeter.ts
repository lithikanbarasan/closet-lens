const REPORT_EVERY_FRAMES = 120

type Count = {
  drawn: number
  triangles: number
}

/**
 * Logs what the Lens draws and how long its scripts take. It's for development
 * only, so keep its object disabled. Turn it on to compare before and after a change.
 *
 * Put it first in the Scene Hierarchy. It times from the first script update until
 * late updates start, which includes InteractionKit, physics and animation but
 * not drawing.
 */
@component
export class SpeedMeter extends BaseScriptComponent {
  private startedAt: number = 0
  private scriptMs: number[] = []
  private frameMs: number[] = []

  onAwake() {
    this.createEvent("UpdateEvent").bind(() => {
      this.startedAt = getRealTimeNanos()
    })
    this.createEvent("LateUpdateEvent").bind(() => this.finishFrame())
  }

  private finishFrame() {
    this.scriptMs.push((getRealTimeNanos() - this.startedAt) / 1e6)
    this.frameMs.push(getDeltaTime() * 1000)
    if (this.scriptMs.length < REPORT_EVERY_FRAMES) {
      return
    }
    print(`SPEED scripts ${this.summarize(this.scriptMs)} | frame ${this.summarize(this.frameMs)}`)
    print(`SPEED drawn ${this.countEverything()}`)
    this.scriptMs = []
    this.frameMs = []
  }

  private summarize(values: number[]): string {
    const sorted = [...values].sort((a, b) => a - b)
    const at = (fraction: number) => sorted[Math.floor((sorted.length - 1) * fraction)].toFixed(2)
    return `median ${at(0.5)} ms, p95 ${at(0.95)} ms, worst ${at(1)} ms`
  }

  private countEverything(): string {
    const parts: string[] = []
    const total: Count = {drawn: 0, triangles: 0}
    for (let i = 0; i < global.scene.getRootObjectsCount(); i++) {
      const root = global.scene.getRootObject(i)
      const count: Count = {drawn: 0, triangles: 0}
      this.count(root, count)
      if (count.drawn > 0) {
        parts.push(`${root.name}: ${count.drawn}/${count.triangles}`)
      }
      total.drawn += count.drawn
      total.triangles += count.triangles
    }
    return `${total.drawn} visuals, ${total.triangles} mesh triangles (${parts.join(", ")})`
  }

  private count(obj: SceneObject, total: Count) {
    if (!obj.enabled) {
      return
    }
    for (const visual of obj.getComponents("Component.BaseMeshVisual")) {
      if (!visual.enabled) {
        continue
      }
      // Text makes its own mesh that scripts can't read, so it only counts as drawn.
      total.drawn++
      if (visual.isOfType("Component.RenderMeshVisual")) {
        const mesh = (visual as RenderMeshVisual).mesh
        total.triangles += mesh ? mesh.extractIndices().length / 3 : 0
      }
    }
    for (const child of obj.children) {
      this.count(child, total)
    }
  }
}
