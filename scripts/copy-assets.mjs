import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const handModelUrl =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
const expectedHandModelSize = 7_819_105
const expectedHandModelSha256 = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'

const source = (...parts) => join(root, 'node_modules', ...parts)
const destination = (...parts) => join(root, 'public', ...parts)

async function copy(sourcePath, destinationPath) {
  await mkdir(dirname(destinationPath), { recursive: true })
  await copyFile(sourcePath, destinationPath)
  console.log(`copied ${destinationPath}`)
}

async function main() {
  const visionPackage = JSON.parse(
    await readFile(source('@mediapipe', 'tasks-vision', 'package.json'), 'utf8'),
  )
  const mediapipeRoot = source('@mediapipe', 'tasks-vision')
  const mediapipeDestination = destination('mediapipe')

  await copy(
    join(mediapipeRoot, 'wasm', 'vision_wasm_internal.js'),
    join(mediapipeDestination, 'wasm', 'vision_wasm_internal.js'),
  )
  await copy(
    join(mediapipeRoot, 'wasm', 'vision_wasm_internal.wasm'),
    join(mediapipeDestination, 'wasm', 'vision_wasm_internal.wasm'),
  )
  await copy(join(mediapipeRoot, 'LICENSE'), join(mediapipeDestination, 'LICENSE'))
  await copy(join(mediapipeRoot, 'NOTICE'), join(mediapipeDestination, 'NOTICE'))
  await writeFile(join(mediapipeDestination, 'VERSION'), `${visionPackage.version}\n`)
  console.log(`wrote ${join(mediapipeDestination, 'VERSION')} = ${visionPackage.version}`)

  const basicPitchRoot = source('@spotify', 'basic-pitch', 'model')
  const basicPitchDestination = destination('models', 'basic-pitch')
  await copy(join(basicPitchRoot, 'model.json'), join(basicPitchDestination, 'model.json'))
  await copy(
    join(basicPitchRoot, 'group1-shard1of1.bin'),
    join(basicPitchDestination, 'group1-shard1of1.bin'),
  )

  const handModelPath = destination('models', 'hand_landmarker.task')
  let handModel
  try {
    handModel = await readFile(handModelPath)
  } catch {
    throw new Error(`Missing hand model. Download ${handModelUrl} to ${handModelPath}`)
  }

  const handModelStats = await stat(handModelPath)
  const handModelSha256 = createHash('sha256').update(handModel).digest('hex')
  if (
    handModelStats.size !== expectedHandModelSize ||
    handModelSha256 !== expectedHandModelSha256
  ) {
    throw new Error(
      `Invalid hand model (size ${handModelStats.size}, SHA-256 ${handModelSha256}). Download ${handModelUrl}`,
    )
  }
  console.log(`verified ${handModelPath}: ${handModelStats.size} bytes, SHA-256 ${handModelSha256}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
