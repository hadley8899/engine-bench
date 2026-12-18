import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Submit neighbouring rigid details in one draw per material and parent.
 * Each moving assembly keeps its own transform. Pick targets and translucent
 * parts retain their individual objects and sort order. */
export function batchCutawayMeshes(meshes: THREE.Mesh[], moving: ReadonlySet<THREE.Mesh>) {
  const byParent = new Map<THREE.Object3D, Map<THREE.Material, THREE.Mesh[]>>()
  for (const mesh of meshes) {
    const { material, parent, geometry } = mesh
    if (!parent || mesh instanceof THREE.InstancedMesh || moving.has(mesh) ||
        mesh.children.length || typeof mesh.userData.cylinder === 'number' ||
        Array.isArray(material) || material.transparent ||
        !geometry.hasAttribute('position') || !geometry.hasAttribute('normal') ||
        !geometry.hasAttribute('uv') || Object.keys(geometry.attributes).length !== 3) continue
    let materials = byParent.get(parent)
    if (!materials) byParent.set(parent, materials = new Map())
    let batch = materials.get(material)
    if (!batch) materials.set(material, batch = [])
    batch.push(mesh)
  }
  const replaced = new Set<THREE.Mesh>()
  const batches: THREE.Mesh[] = []
  for (const [parent, materials] of byParent) {
    for (const [material, parts] of materials) {
      if (parts.length < 2) continue
      const sources = parts.map((part) => {
        part.updateMatrix()
        const geometry = part.geometry.clone().applyMatrix4(part.matrix)
        if (!geometry.index)
          geometry.setIndex(Array.from({ length: geometry.attributes.position.count }, (_, i) => i))
        return geometry
      })
      const geometry = mergeGeometries(sources)
      for (const source of sources) source.dispose()
      if (!geometry) continue
      const batch = new THREE.Mesh(geometry, material)
      batch.castShadow = parts.some((part) => part.castShadow)
      batch.receiveShadow = parts.some((part) => part.receiveShadow)
      parent.add(batch)
      batches.push(batch)
      for (const part of parts) {
        part.removeFromParent()
        part.geometry.dispose()
        replaced.add(part)
      }
    }
  }
  return [...meshes.filter((mesh) => !replaced.has(mesh)), ...batches]
}
