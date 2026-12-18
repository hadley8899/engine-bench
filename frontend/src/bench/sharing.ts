import { recipeSchema, validateEngine } from '../sim/schema'
import type { Conditions, EngineDefinition } from '../sim/schema'

export const recipeLimit = 50000
export const buildPrefix = '#build='

export function buildRecipe(engine: EngineDefinition, conditions: Conditions) {
  return { format: 'engine-bench/1', engine, conditions }
}

export async function buildLink(engine: EngineDefinition, conditions: Conditions) {
  const source = new Blob([JSON.stringify(buildRecipe(engine, conditions))])
  if (source.size > recipeLimit) throw new Error('Recipe exceeds the 50 kB limit.')
  const stream = source.stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  const encoded = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_')
  return location.origin + location.pathname + buildPrefix + encoded
}

export async function readLink(hash: string) {
  if (!hash.startsWith(buildPrefix) || hash.length > 70000)
    throw new Error('Invalid build link.')
  const encoded = hash.slice(buildPrefix.length).replaceAll('-', '+').replaceAll('_', '/')
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const data = new Uint8Array(recipeLimit)
  let size = 0
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    if (size + chunk.value.length > recipeLimit) {
      await reader.cancel()
      throw new Error('Recipe exceeds the 50 kB limit.')
    }
    data.set(chunk.value, size)
    size += chunk.value.length
  }
  const recipe = recipeSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, size))))
  return { engine: validateEngine(recipe.engine), conditions: recipe.conditions }
}

export function downloadJSON(filename: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
