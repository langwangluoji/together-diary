import {useEffect,useRef,useState} from 'react';
import {useDiary} from '../lib/store';
import * as db from '../lib/db';
import {folderPicker,writeFolderBackup} from '../lib/folder-backup';
import type {BackupDirectory} from '../lib/folder-backup';

export function FolderBackup({visible}:{visible:boolean}) {
 const d=useDiary();
 const [folder,setFolder]=useState<BackupDirectory|null>(null);
 const [status,setStatus]=useState('尚未选择电脑文件夹');
 const [writing,setWriting]=useState(false);
 const [retry,setRetry]=useState(0);
 const failed=useRef(false);
 const live=useRef(true), generation=useRef(0), busy=useRef(false), attempted=useRef('');
 const latest=useRef(d);latest.current=d;
 const fingerprint=JSON.stringify(d.records.filter(r=>!r.deleted_at).map(r=>[r.id,r.payload,r.visibility,r.space_id]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),
  (_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 const currentFingerprint=useRef(fingerprint);currentFingerprint.current=fingerprint;
 useEffect(()=>{
  live.current=true;
  const resume=()=>{if(failed.current&&!busy.current){attempted.current='';setRetry(n=>n+1)}};
  window.addEventListener('online',resume);window.addEventListener('focus',resume);
  if(folderPicker) void db.getMeta<BackupDirectory>(d.ns,'backup-folder').then(f=>{
   if(live.current&&f){setFolder(f);setStatus('文件夹已记住，正在检查授权');}
  }).catch(()=>{if(live.current)setStatus('读取文件夹设置失败，请重新选择');});
  return ()=>{live.current=false;generation.current++;window.removeEventListener('online',resume);window.removeEventListener('focus',resume)};
 },[d.ns]);
 async function write(target:BackupDirectory) {
  if(busy.current) return;
  busy.current=true;setWriting(true);
  const owner=d.ns,epoch=generation.current;
  attempted.current=currentFingerprint.current;
  const valid=()=>live.current&&generation.current===epoch&&latest.current.ns===owner;
  try {
   setStatus('正在备份文字和照片…');
   const snapshot=await latest.current.buildBackup();
   await writeFolderBackup(target,owner,snapshot,valid);
   if(valid()){failed.current=false;setStatus('已备份 · '+new Date().toLocaleTimeString('zh-CN'));}
  } catch(e) {if(valid()){failed.current=true;setStatus(e instanceof Error?e.message:'备份失败，请检查文件夹权限和磁盘空间');}}
  finally {busy.current=false;if(live.current)setWriting(false);}
 }
 const writeRef=useRef(write);writeRef.current=write;
 useEffect(()=>{
  if(!folder||writing||attempted.current===fingerprint)return;
  const timer=setTimeout(()=>void writeRef.current(folder),10000);
  return ()=>clearTimeout(timer);
 },[folder,fingerprint,writing,retry]);
 async function choose() {
  try {
   const selected=await folderPicker!.call(window,{mode:'readwrite',id:'together-diary-backup'});
   if(!live.current)return;
   generation.current++;attempted.current='';
   await db.setMeta(d.ns,'backup-folder',selected);
   setFolder(selected);await write(selected);
  } catch(e) {if(live.current)setStatus(e instanceof Error&&e.name==='AbortError'?'未更改备份文件夹':e instanceof Error?e.message:'选择文件夹失败');}
 }
 return <section className="settings-card" hidden={!visible}>
  <h2>自动备份到电脑文件夹</h2>
  <p>电脑网页保持打开时，内容变化后约 10 秒自动更新完整备份，包含文字和照片；两人跨设备同步继续使用云端。</p>
  <p className="muted">建议选择 E:\Document\FILE_package\日记项目\日记数据。备份为明文 JSON 文件，不含账号密码、登录凭据或 DeepSeek Key；请保存在自己的私有文件夹。</p>
  {!folderPicker?<p>此浏览器不支持直接写入文件夹。请使用电脑版 Edge 或 Chrome；当前设备仍可使用“导出完整备份”。</p>:<>
   <button className="secondary" disabled={writing} onClick={()=>void choose()}>{folder?'更换备份文件夹':'选择备份文件夹'}</button>
   {folder&&<>
    <p>保存位置：{folder.name} / 两人日记备份 / {d.ns} / 完整备份.json</p>
    <button className="secondary" disabled={writing} onClick={()=>{
     void folder.requestPermission({mode:'readwrite'}).then(async permission=>{
      if(permission==='granted'&&live.current)await write(folder);
      else if(live.current)setStatus('尚未获得文件夹写入授权');
     }).catch(e=>{if(live.current)setStatus(String(e))});
    }}>恢复文件夹授权并立即备份</button>
    <button className="text-button" disabled={writing} onClick={()=>{
     generation.current++;setFolder(null);setStatus('自动备份已停用，已有文件保留');
     void db.setMeta(d.ns,'backup-folder',null).catch(()=>setStatus('停用设置保存失败，请重试'));
    }}>停止文件夹备份</button>
   </>}
  </>}
  <p role="status">{status}</p>
  <p className="muted">关闭网页、电脑休眠或关机时暂停。重新打开后可能需要恢复授权。文件是完整备份包，照片包含在文件中，可通过网站导入恢复；电脑文件的修改不会反向上传。</p>
 </section>;
}
