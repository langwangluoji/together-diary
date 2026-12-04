import { useEffect, useRef, useState } from 'react';
import type { JourneyEvent } from './journey';
import { buildRouteSummary } from './route-summary';
import { useDiary } from '../../lib/store';
import { cloud } from '../../lib/cloud';
import { safeMarkdown } from '../../lib/markdown';
export function RouteSummary({events,label,close}:{events:JourneyEvent[];label:string;close:()=>void}) {
 const d=useDiary();
 const [agree,setAgree]=useState(false),[busy,setBusy]=useState(false),[summary,setSummary]=useState(''),[error,setError]=useState('');
 let rows:ReturnType<typeof buildRouteSummary>=[],validation='';
 try {rows=buildRouteSummary(events,d.uid);}catch(e){validation=e instanceof Error?e.message:'路线数据不正确';}
 const identity=JSON.stringify([d.uid,d.space?.id,rows]);
 const current=useRef(identity);current.current=identity;
 useEffect(()=>{setAgree(false);setSummary('');setError('');return ()=>{current.current='';};},[identity]);
 async function generate(){
  if(!cloud||!d.user||!agree||validation||busy)return;
  const requestIdentity=identity;setBusy(true);setError('');setSummary('');
  try {
   const result=await cloud.functions.invoke('route-summary',{body:{acknowledged:true,events:rows}});
   if(result.error){let message='路线总结暂时不可用，请稍后重试';try{message=(await (result.error as {context?:Response}).context?.json())?.error||message;}catch{}throw new Error(message);}
   if(typeof result.data?.summary!=='string'||!result.data.summary.trim()||result.data.summary.length>8000)throw new Error('未收到有效路线总结');
   if(current.current===requestIdentity)setSummary(result.data.summary);
  }catch(e){if(current.current===requestIdentity)setError(e instanceof Error?e.message:'路线总结失败');}
  finally{setBusy(false);setAgree(false);}
 }
 return <div className='modal-backdrop'><section className='modal' role='dialog' aria-modal='true' aria-label='AI 路线总结'>
  <div className='section-heading'><h2>AI 路线总结</h2><button className='small' onClick={close}>关闭</button></div>
  <p>{label} · 我的路线 {rows.length} 段</p>
  <p>根据当前筛选范围内自己的路线，整理移动、停留和记录间断。仅发送日期、起止时间、时长、距离及交通方式；坐标、姓名、日记和照片不会发送。伴侣路线不参与本次总结。</p>
  <p className='muted'>复用设置中保存的 DeepSeek Key，使用你的 API 额度，与日记总结合计每日最多 10 次，失败请求也计入。最多处理 120 段，超出时请缩小日期范围。</p>
  {!d.user&&<p role='status'>登录并验证邮箱后可生成总结。</p>}
  {validation&&<p role='status'>{validation}</p>}
  <label className='checkbox'><input type='checkbox' checked={agree} disabled={busy} onChange={e=>setAgree(e.target.checked)}/>我同意将上述路线摘要发送给 DeepSeek，并使用自己的 API 额度。</label>
  <button className='primary' disabled={!d.user||!cloud||!agree||busy||!!validation} onClick={()=>void generate()}>{busy?'正在整理路线…':'生成路线总结'}</button>
  {error&&<p role='alert'>{error}</p>}{summary&&<><p className='muted'>AI 生成草稿，请核对事实。交通方式为估计或手动标注，记录间断不代表连续行程。</p><div className='markdown' dangerouslySetInnerHTML={{__html:safeMarkdown(summary)}}/></>}
 </section></div>;
}
