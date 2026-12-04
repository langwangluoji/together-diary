import {parseLoginInput} from './login.mjs'
import { createHash } from 'node:crypto'
import net from 'node:net'
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { directory, verifyArchive, restoreArchive } from './archive.mjs'
import { request, archivePass } from './relay.mjs'
import { atomic, saveSession, loadSession, sessionActor } from './session.mjs'

const help = `双人日记 · Windows 加密归档（Node.js 22 或更新版本）
  node desktop/cli.mjs configure   选择已存在的本地 NTFS 归档目录及 Supabase 项目
  node desktop/cli.mjs login       使用已注册邮箱和邮件登录链接或验证码登录
  node desktop/cli.mjs --once      归档一次，成功后提交回执
  node desktop/cli.mjs watch       每 5 分钟检查一次，Ctrl+C 退出
  node desktop/cli.mjs verify <归档目录>           离线校验归档及恢复清单
  node desktop/cli.mjs restore <归档目录> <目标目录>  校验并复制到已有的独立目录
  node desktop/cli.mjs --help      显示帮助
当前用户登录时自动启动可运行 desktop/install-logon.ps1。`

async function prompt(label,hidden=false) {
  if (!process.stdin.isTTY) throw Error('An interactive terminal is required.')
  process.stdout.write(label+' ')
  const terminal = createInterface({input:process.stdin,output:hidden ? new Writable({write(c,e,done){done()}}) : process.stdout,terminal:true})
  try { return (await terminal.question('')).trim() }
  finally { terminal.close(); if(hidden) process.stdout.write('\n') }
}
function validate(config) {
  const u = new URL(config.url)
  if (u.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname) || u.origin !== config.url)
    throw Error('Enter a hosted Supabase HTTPS project origin.')
  if (!config.key.startsWith('sb_publishable_')) {
    let role
    try { role = JSON.parse(Buffer.from(config.key.split('.')[1],'base64url')).role } catch {}
    if (role !== 'anon') throw Error('Use a publishable or anon key.')
  }
}
async function run() {
  const command = process.argv[2] ?? '--help'
  if (command === '--help') { console.log(help); return }
  if (command === 'verify' || command === 'restore') {
    const root = process.argv[3]
    if (!root || (command === 'restore' && !process.argv[4])) throw Error('Provide absolute archive directories. See --help.')
    const result = command === 'verify' ? await verifyArchive(root) : await restoreArchive(root,process.argv[4])
    console.log('已校验 '+result.verified+' 项密文，共 '+result.bytes+' 字节。'+(command === 'restore' ? '独立副本已写入目标目录。' : ''))
    return
  }
  if (!['configure','login','--once','watch'].includes(command)) throw Error('Unknown command. See --help.')
  if (process.platform !== 'win32') throw Error('Windows is required.')
  const state = await directory(path.join(process.env.LOCALAPPDATA,'TogetherDiaryArchive'),true)
  const lock = net.createServer(socket=>socket.destroy())
  const name = createHash('sha256').update(state.toLowerCase()).digest('hex')
  await new Promise((resolve,reject)=>{
    lock.once('error',()=>reject(Error('Another archive process is active. Stop it first.')))
    lock.listen('\\\\.\\pipe\\TogetherDiaryArchive-'+name,resolve)
  })
  try {
    const settings = path.join(state,'config.json')
    const secret = path.join(state,'session.dpapi')
    if (command === 'configure') {
      const url = (await prompt('Supabase 项目 URL')).replace(/\/+$/,'')
      const key = await prompt('Supabase publishable / anon key')
      const root = await directory(await prompt('已有的归档目录绝对路径'))
      const config = {url,key,root}
      validate(config)
      await atomic(settings,JSON.stringify(config))
      console.log('归档配置已保存。')
      return
    }
    const config = JSON.parse(await readFile(settings,'utf8'))
    validate(config)
    if (command === 'login') {
      const email = await prompt('已注册的邮箱地址')
      await request(config,'/auth/v1/otp',{email,create_user:false})
      console.log('邮件若只有 Sign in：右键该按钮，复制链接地址。请勿先点击，已使用的链接会失效。')
      const token = await prompt('粘贴 Sign in 原始链接或填写验证码（隐藏输入，粘贴后按回车）',true)
      const input = parseLoginInput(config.url,email,token)
      let result
      try {
        result = input.type==='session' ? input.session : await request(config,'/auth/v1/verify',input.body)
      } catch(error) {
        if(error.status===400||error.status===403||error.status===422)throw Error('登录链接已使用、过期或无效。请重新运行 login 并复制最新邮件的按钮链接。')
        throw error
      }
      await saveSession(secret,config.url,result)
      console.log('登录成功，凭据已使用当前 Windows 用户的 DPAPI 加密。')
      return
    }
    let session = await loadSession(secret,config.url)
    const actor = sessionActor(session.access_token)
    const rpc = async(name,body)=>{
      const route = '/rest/v1/rpc/'+name
      try { return await request(config,route,body,session.access_token) }
      catch (error) { if (error.status !== 401) throw error }
      const fresh = await request(config,'/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh_token})
      session = await saveSession(secret,config.url,fresh,actor)
      return request(config,route,body,session.access_token)
    }
    do {
      try { console.log('已核验并归档 '+await archivePass(config.root,rpc,actor)+' 项。') }
      catch(error) {
        if (command === '--once' || error.status===401 || error.status===400) throw error
        console.error(new Date().toISOString(),error.message)
      }
      if (command==='watch') await delay(300000)
    } while(command==='watch')
  } finally { lock.close() }
}
run().catch(error=>{console.error(error.message); process.exitCode=1})
