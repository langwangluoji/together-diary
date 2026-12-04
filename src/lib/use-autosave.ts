import { useEffect, useRef, useState } from 'react';
import type { LocalRecord, Payload } from './model';

export function useAutosave({draftKey, initial, payload, visibility, save, prepare, paused=false}: {
  draftKey:string; initial:LocalRecord; payload:Payload; visibility:'private'|'couple';
  save:(p:Payload,v:'private'|'couple',old:LocalRecord)=>Promise<LocalRecord>;
  prepare?:(p:Payload,record:LocalRecord)=>Payload|null; paused?:boolean;
}) {
  const record=useRef(initial);
  const latest=useRef({payload,visibility,save,prepare,paused});
  latest.current={payload,visibility,save,prepare,paused};
  const signature=(p:Payload,v:string)=>JSON.stringify([p,v]);
  const saved=useRef(signature(initial.payload,initial.visibility));
  const active=useRef(true);
  const flight=useRef<Promise<void>|null>(null);
  const [state,setState]=useState('');
  function draft() {
    localStorage.setItem(draftKey,JSON.stringify({payload:latest.current.payload,visibility:latest.current.visibility,record:record.current}));
  }
  async function flush() {
    if(flight.current) return flight.current;
    const task=async()=>{
      while(active.current) {
        const {payload:p,visibility:v,save:write,prepare,paused}=latest.current;
        if(paused)return;
        const prepared=prepare?prepare(p,record.current):(p.title.trim()?p:null);
        const s=signature(p,v);
        if(s===saved.current || !prepared) return;
        setState('正在保存…');
        try {
          record.current=await write(prepared,v,record.current);
          saved.current=s;
          if(active.current) { draft(); setState('已保存到此设备'); }
        } catch(e) {
          if(active.current) setState(e instanceof Error?e.message:'保存失败，草稿已保留');
          throw e;
        }
      }
    };
    flight.current=task().finally(()=>{flight.current=null});
    return flight.current;
  }
  const flushRef=useRef(flush); flushRef.current=flush;
  useEffect(()=>{
    active.current=true;
    const onHide=()=>{if(document.visibilityState==='hidden') void flushRef.current().catch(()=>{});};
    const onBlur=()=>{void flushRef.current().catch(()=>{});};
    document.addEventListener('visibilitychange',onHide);
    window.addEventListener('blur',onBlur);
    return ()=>{active.current=false;document.removeEventListener('visibilitychange',onHide);window.removeEventListener('blur',onBlur)};
  },[]);
  useEffect(()=>{
    try { draft(); } catch { setState('设备草稿空间不足，请导出备份后清理空间'); }
    if(paused) {setState('正在输入，草稿已保留');return;}
    if(prepare?!prepare(payload,record.current):!payload.title.trim()) {setState(prepare?'随手写一点，自动保存':'草稿已保留，填写标题后自动保存');return;}
    if(signature(payload,visibility)===saved.current) return;
    setState('等待自动保存…');
    const timer=setTimeout(()=>{void flushRef.current().catch(()=>{});},900);
    return ()=>clearTimeout(timer);
  },[payload,visibility,draftKey,paused]);
  return {flush,state,record};
}
