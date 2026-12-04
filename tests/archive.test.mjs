import { describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { archiveItem } from '../desktop/archive.mjs'
import { archivePass } from '../desktop/relay.mjs'

const envelope = {v:1,salt:Buffer.alloc(16).toString('base64'),iv:Buffer.alloc(12).toString('base64'),ciphertext:Buffer.alloc(24).toString('base64')}
const bytes = JSON.stringify(envelope)
const item = {id:randomUUID(),owner_id:randomUUID(),kind:'track',envelope,bytes:Buffer.byteLength(bytes),sha256:createHash('sha256').update(bytes).digest('hex')}
const {envelope: ignored, ...metadata} = item
async function fixture(fn) {
  const root = await mkdtemp(path.join(tmpdir(),'archive-test-'))
  const receipts = []
  try { await fn(root, async row => receipts.push(row.sha256), receipts) }
  finally { await rm(root,{recursive:true,force:true}) }
}
describe('encrypted desktop archive',()=>{
  it('retries an interrupted receipt and advances the UUID cursor',()=>fixture(async(root)=>{
    const calls = []
    let first = true
    const rpc = async(name,args)=>{
      calls.push({name,args})
      if(name==='relay_archive_page') return args.p_after ? [] : [metadata]
      if(name==='relay_get') return [item]
      if(first) {first=false; throw Error('network disconnected')}
      expect(await readFile(path.join(root,item.owner_id,item.kind,item.id+'.json'),'utf8')).toBe(bytes)
      return null
    }
    await expect(archivePass(root,rpc,item.owner_id)).rejects.toThrow('1 failed')
    expect(await archivePass(root,rpc,item.owner_id)).toBe(1)
    expect(calls.filter(call=>call.name==='relay_get')).toHaveLength(1)
    expect(calls.at(-2)).toEqual({name:'relay_receipt',args:{p_actor:item.owner_id,p_item:item.id,p_role:'archive',p_sha256:item.sha256}})
    expect(calls.at(-1).args.p_after).toBe(item.id)
  }))
  it('reconciles available cloud items into a second empty root after a receipt',()=>fixture(async(root)=>{
    const receipts = []
    const rpc = async(name,args)=>{
      if(name==='relay_archive_page') {
        expect(args.p_limit).toBe(50)
        return args.p_after ? [] : [metadata]
      }
      if(name==='relay_get') return [item]
      receipts.push(args)
    }
    for (const disk of ['first','replacement']) {
      const target = path.join(root,disk)
      await mkdir(target)
      await archivePass(target,rpc,item.owner_id)
      expect(await readFile(path.join(target,item.owner_id,item.kind,item.id+'.json'),'utf8')).toBe(bytes)
    }
    expect(receipts).toHaveLength(2)
    expect(receipts[0]).toEqual(receipts[1])
  }))
  it('rechecks local ciphertext after a successful poll without fetching it again',()=>fixture(async(root)=>{
    let downloads = 0
    let receipts = 0
    const rpc = async(name,args)=>{
      if (name==='relay_archive_page') return args.p_after ? [] : [metadata]
      if (name==='relay_get') { downloads++; return [item] }
      if (name==='relay_receipt') receipts++
    }
    await archivePass(root,rpc,item.owner_id)
    await archivePass(root,rpc,item.owner_id)
    expect([downloads,receipts]).toEqual([1,2])
    await writeFile(path.join(root,item.owner_id,item.kind,item.id+'.json'),'x'.repeat(bytes.length))
    await expect(archivePass(root,rpc,item.owner_id)).rejects.toThrow('1 failed')
    expect([downloads,receipts]).toEqual([1,2])
  }))
  it('publishes verifiable ciphertext before receipt and can retry',()=>fixture(async(root,receipt,list)=>{
    const shuffled = {ciphertext:envelope.ciphertext,iv:envelope.iv,v:1,salt:envelope.salt}
    const file = await archiveItem(root,{...item,envelope:shuffled},receipt)
    expect(await readFile(file,'utf8')).toBe(bytes)
    await archiveItem(root,item,receipt)
    expect(list).toEqual([item.sha256,item.sha256])
  }))
  it.each([{id:'../escape'},{owner_id:'../escape'},{sha256:'a'.repeat(64)},{kind:'../outside'}])('rejects malformed input',change=>fixture(async(root,receipt,list)=>{
    await expect(archiveItem(root,{...item,...change},receipt)).rejects.toThrow()
    expect(list).toEqual([])
  }))
  it('retains a damaged pre-existing archive without acknowledgement',()=>fixture(async(root,receipt,list)=>{
    const file = await archiveItem(root,item,async()=>{})
    await writeFile(file,'interrupted')
    await expect(archiveItem(root,item,receipt)).rejects.toThrow()
    expect(await readFile(file,'utf8')).toBe('interrupted')
    expect(list).toEqual([])
  }))
  it('refuses redirected owner directories',()=>fixture(async(root,receipt,list)=>{
    const other = path.join(root,'other')
    await mkdir(other)
    await symlink(other,path.join(root,item.owner_id),process.platform==='win32'?'junction':'dir')
    await expect(archiveItem(root,item,receipt)).rejects.toThrow()
    expect(list).toEqual([])
  }))
  it('withholds receipt on failed publication',()=>fixture(async(root,receipt,list)=>{
    await writeFile(path.join(root,item.owner_id),'blocked')
    await expect(archiveItem(root,item,receipt)).rejects.toThrow()
    expect(list).toEqual([])
  }))
})
