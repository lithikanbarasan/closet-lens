/** Draws lines as thin flat strips, since a mesh has no line width of its own. */
export function buildStripMesh(segments: [vec2, vec2][], thicknessCm: number): RenderMesh {
  const builder = new MeshBuilder([
    {name: "position", components: 3},
    {name: "normal", components: 3},
    {name: "texture0", components: 2}
  ])
  builder.topology = MeshTopology.Triangles
  builder.indexType = MeshIndexType.UInt16

  for (const [from, to] of segments) {
    const along = to.sub(from).normalize().uniformScale(thicknessCm / 2)
    const across = new vec2(-along.y, along.x)
    // Run slightly past each end so the corners join up.
    const start = from.sub(along)
    const end = to.add(along)

    const first = builder.getVerticesCount()
    for (const corner of [start.add(across), start.sub(across), end.sub(across), end.add(across)]) {
      builder.appendVerticesInterleaved([corner.x, corner.y, 0, 0, 0, 1, 0, 0])
    }
    builder.appendIndices([first, first + 1, first + 2, first, first + 2, first + 3])
  }

  builder.updateMesh()
  return builder.getMesh()
}

/** Joins points into a line, for shapes with bends or curves. */
export function connect(points: vec2[]): [vec2, vec2][] {
  return points.slice(1).map((point, i): [vec2, vec2] => [points[i], point])
}

/** The same material in its own color, visible from both sides. */
export function tinted(material: Material, color: vec4): Material {
  const copy = material.clone()
  copy.mainPass.baseColor = color
  copy.mainPass.twoSided = true
  return copy
}
