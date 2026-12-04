import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { link, lstat, mkdir, open, realpath, unlink, readdir } from 'node:fs/promises'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

export async function directory(dir, create = false) {
  if (!path.isAbsolute(dir)) throw Error('Choose an absolute directory.')
  const resolved = path.resolve(dir)
  const parent = path.dirname(resolved)
  if (parent !== resolved) await directory(parent)
  if (create) {
    try { await mkdir(resolved,{mode:0o700}) }
    catch (err) { if (err.code !== 'EEXIST') throw err }
  }
  const st = await lstat(resolved)
  if (st.isSymbolicLink() || !st.isDirectory() || path.relative(resolved,await realpath(resolved)) !== '')
    throw Error('Archive directory is redirected or unavailable.')
  return resolved
}

export async function archiveItem(root,row,receipt) {
  const {v,salt,iv,ciphertext} = row.envelope
  if (v !== 1 || ![salt,iv,ciphertext].every(x=>typeof x==='string' && x.length>0) || Object.keys(row.envelope).length !== 4)
    throw Error('Unsupported envelope.')
  const bytes = Buffer.from(JSON.stringify({v,salt,iv,ciphertext}))
  if (hash(bytes) !== row.sha256 || bytes.length !== Number(row.bytes)) throw Error('Archive digest or length mismatch.')
  const final = await archivePath(root,row)
  await publish(path.dirname(final),final,bytes)
  if (!await verifyExisting(root,row)) throw Error('Archive file disappeared.')
  await persistMetadata(root,row)
  await receipt(row)
  return final
}

export async function persistMetadata(root,row) {
  if (!await verifyExisting(root,row)) throw Error('Archive file disappeared.')
  const final = (await archivePath(root,row)).replace(/\.json$/,'.meta.json')
  const metadata = {schemaVersion:1,id:row.id,owner_id:row.owner_id,kind:row.kind,bytes:Number(row.bytes),sha256:row.sha256}
  const bytes = Buffer.from(JSON.stringify(metadata))
  await publish(path.dirname(final),final,bytes)
  const saved = await readRegular(final)
  if (!saved.equals(bytes)) throw Error('Archive recovery metadata mismatch.')
}

async function readRegular(file) {
  const before = await lstat(file)
  if (!before.isFile() || before.isSymbolicLink()) throw Error('Invalid archive file.')
  const handle = await open(file,'r')
  try {
    const current = await handle.stat()
    if (before.dev !== current.dev || before.ino !== current.ino) throw Error('Archive file changed.')
    return await handle.readFile()
  } finally { await handle.close() }
}

async function* recoveryRows(root) {
  await directory(root)
  for (const owner of await readdir(root)) {
    if (!uuid.test(owner)) continue
    const ownerDir = await directory(path.join(root,owner))
    for (const kind of ['track','snapshot']) {
      const dir = path.join(ownerDir,kind)
      try { await directory(dir) } catch (error) { if (error.code === 'ENOENT') continue; throw error }
      const names = await readdir(dir)
      const ids = new Set(names.filter(name=>/\.json$/.test(name)).map(name=>name.replace(/(?:\.meta)?\.json$/,'')))
      for (const id of ids) {
        if (!uuid.test(id)) throw Error('Invalid archive entry.')
        const row = JSON.parse((await readRegular(path.join(dir,id+'.meta.json'))).toString('utf8'))
        if (row.schemaVersion !== 1 || row.id !== id || row.owner_id !== owner || row.kind !== kind ||
            !Number.isSafeInteger(row.bytes) || row.bytes <= 0 || !/^[0-9a-f]{64}$/.test(row.sha256))
          throw Error('Invalid archive recovery metadata.')
        if (!await verifyExisting(root,row)) throw Error('Archive file disappeared.')
        yield row
      }
    }
  }
}

export async function verifyArchive(root) {
  const summary = {verified:0,bytes:0}
  for await (const row of recoveryRows(root)) { summary.verified++; summary.bytes += row.bytes }
  return summary
}

export async function restoreArchive(root,destination) {
  if (path.resolve(root).toLowerCase() === path.resolve(destination).toLowerCase()) throw Error('Choose a separate restore directory.')
  await directory(destination)
  const summary = {verified:0,bytes:0}
  for await (const row of recoveryRows(root)) {
    const bytes = await readRegular(await archivePath(root,row))
    if (bytes.length !== row.bytes || hash(bytes) !== row.sha256) throw Error('Archive changed during restore.')
    await archiveItem(destination,{...row,envelope:JSON.parse(bytes.toString('utf8'))},async()=>{})
    summary.verified++; summary.bytes += row.bytes
  }
  return summary
}

async function archivePath(root,row) {
  if (!uuid.test(row.id) || !uuid.test(row.owner_id) || !['track','snapshot'].includes(row.kind)) throw Error('Invalid archive identity.')
  const owner = await directory(path.join(await directory(root),row.owner_id),true)
  const dir = await directory(path.join(owner,row.kind),true)
  return path.join(dir,row.id+'.json')
}

export async function verifyExisting(root,row) {
  const final = await archivePath(root,row)
  let stat
  try { stat = await lstat(final) }
  catch (error) { if (error.code === 'ENOENT') return false; throw error }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== Number(row.bytes)) throw Error('Invalid archive file.')
  const saved = await open(final,'r')
  try {
    const current = await saved.stat()
    if (stat.dev !== current.dev || stat.ino !== current.ino || hash(await saved.readFile()) !== row.sha256)
      throw Error('Archive verification failed.')
  } finally { await saved.close() }
  return true
}

async function publish(dir,final,bytes) {
  const temp = path.join(dir,'.'+randomUUID()+'.tmp')
  let handle
  try {
    handle = await open(temp,'wx',0o600)
    try { await handle.writeFile(bytes); await handle.sync() }
    finally { await handle.close() }
    await directory(dir)
    // Atomic no-replace publication on NTFS. Existing files are verified independently.
    try { await link(temp,final) }
    catch (err) { if (err.code !== 'EEXIST') throw err }
  } finally { if (handle) await unlink(temp) }
}
