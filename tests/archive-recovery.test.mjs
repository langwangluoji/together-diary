import { describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import * as archive from '../desktop/archive.mjs'
const envelope = {v:1,salt:'AAAAAAAAAAAAAAAAAAAAAA==',iv:'AAAAAAAAAAAAAAAA',ciphertext:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'}
const bytes = JSON.stringify(envelope)
const row = {id:'00000000-0000-0000-0000-000000000001',owner_id:'00000000-0000-0000-0000-000000000002',kind:'track',envelope,bytes:Buffer.byteLength(bytes),sha256:createHash('sha256').update(bytes).digest('hex')}
async function fixture(fn) {
 const root = await mkdtemp(path.join(tmpdir(),'archive-recovery-'))
 try { await fn(root) } finally { await rm(root,{recursive:true,force:true}) }
}
describe('offline archive recovery',()=>{
 it('persists recovery metadata before issuing receipt',()=>fixture(async root=>{
  await archive.archiveItem(root,row,async()=>{
   const saved=JSON.parse(await readFile(path.join(root,row.owner_id,row.kind,row.id+'.meta.json'),'utf8'))
   expect(saved).toEqual({schemaVersion:1,id:row.id,owner_id:row.owner_id,kind:'track',bytes:row.bytes,sha256:row.sha256})
  })
 }))
 it('verifies and copies an archive offline without changing the source',()=>fixture(async root=>{
  const file=await archive.archiveItem(root,row,async()=>{})
  const destination=path.join(root,'restored'); await mkdir(destination)
  expect(await archive.verifyArchive(root)).toEqual({verified:1,bytes:row.bytes})
  expect(await archive.restoreArchive(root,destination)).toEqual({verified:1,bytes:row.bytes})
  expect(await readFile(path.join(destination,row.owner_id,row.kind,row.id+'.json'),'utf8')).toBe(bytes)
  expect(await readFile(file,'utf8')).toBe(bytes)
 }))
 it('rejects corrupt bytes before recovery publication',()=>fixture(async root=>{
  const file=await archive.archiveItem(root,row,async()=>{})
  await writeFile(file,'x'.repeat(row.bytes))
  await expect(archive.verifyArchive(root)).rejects.toThrow()
  const destination=path.join(root,'restored'); await mkdir(destination)
  await expect(archive.restoreArchive(root,destination)).rejects.toThrow()
  expect(await readFile(file,'utf8')).toBe('x'.repeat(row.bytes))
 }))
 it('rejects missing metadata rather than claiming a verified empty backup',()=>fixture(async root=>{
  await archive.archiveItem(root,row,async()=>{})
  await rm(path.join(root,row.owner_id,row.kind,row.id+'.meta.json'))
  await expect(archive.verifyArchive(root)).rejects.toThrow()
 }))
 it('preserves corrupted recovery metadata and withholds receipt',()=>fixture(async root=>{
  await archive.archiveItem(root,row,async()=>{})
  const meta=path.join(root,row.owner_id,row.kind,row.id+'.meta.json')
  await writeFile(meta,'damaged')
  let receipts=0
  await expect(archive.archiveItem(root,row,async()=>{receipts++})).rejects.toThrow()
  expect(receipts).toBe(0)
  expect(await readFile(meta,'utf8')).toBe('damaged')
 }))
 it('preserves a corrupt restore target and supports retry into another root',()=>fixture(async root=>{
  await archive.archiveItem(root,row,async()=>{})
  const destination=path.join(root,'restored'); await mkdir(destination)
  const file=await archive.archiveItem(destination,row,async()=>{})
  await writeFile(file,'damaged')
  await expect(archive.restoreArchive(root,destination)).rejects.toThrow()
  expect(await readFile(file,'utf8')).toBe('damaged')
  expect(await archive.verifyArchive(root)).toEqual({verified:1,bytes:row.bytes})
 }))
})
