import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { open, readFile, rename, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'

export async function atomic(file,data) {
  const temp = file+'.'+randomUUID()+'.tmp'
  const fd = await open(temp,'wx',0o600)
  try {
    try { await fd.writeFile(data); await fd.sync() } finally { await fd.close() }
    await rename(temp,file)
  } finally { await rm(temp,{force:true}) }
}
export function dpapi(mode,bytes) {
  if (process.platform !== 'win32') throw Error('Windows DPAPI is required.')
  const script = fileURLToPath(new URL('./protect.ps1',import.meta.url))
  const exe = path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
  return new Promise((resolve,reject)=>{
    const child = spawn(exe,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,mode],{windowsHide:true,stdio:['pipe','pipe','ignore']})
    const chunks = []
    child.on('error',reject)
    child.stdin.on('error',reject)
    child.stdout.on('data',part=>chunks.push(part))
    child.on('close',code=>code===0 ? resolve(Buffer.from(Buffer.concat(chunks).toString(),'base64')) : reject(Error('Current-user DPAPI operation failed.')))
    child.stdin.end(bytes.toString('base64'))
  })
}
export function sessionActor(accessToken) {
  let subject
  try { subject = JSON.parse(Buffer.from(accessToken.split('.')[1],'base64url')).sub } catch {}
  if (typeof subject !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(subject))
    throw Error('Invalid session identity. Run login again.')
  return subject
}
export async function saveSession(file,url,auth,expectedActor) {
  if (!auth.access_token || !auth.refresh_token) throw Error('Incomplete authentication response.')
  const actor = sessionActor(auth.access_token)
  if (expectedActor && actor !== expectedActor) throw Error('Session identity changed. Run login again.')
  const session = {url,access_token:auth.access_token,refresh_token:auth.refresh_token}
  await atomic(file,await dpapi('protect',Buffer.from(JSON.stringify(session))))
  return session
}
export async function loadSession(file,url) {
  const data = JSON.parse((await dpapi('unprotect',await readFile(file))).toString())
  if (data.url !== url) throw Error('Run login for this project.')
  return data
}
