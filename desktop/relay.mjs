import { archiveItem, verifyExisting, persistMetadata } from './archive.mjs'

export async function request(config,route,body,token) {
  const headers = {'Content-Type':'application/json',apikey:config.key}
  if (token) headers.Authorization = 'Bearer '+token
  const result = await fetch(config.url+route,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(60000)})
  if (!result.ok) throw Object.assign(Error('Request failed (HTTP '+result.status+').'),{status:result.status})
  const raw = await result.text()
  return raw ? JSON.parse(raw) : null
}
export async function archivePass(root,rpc,actor) {
  let cursor = null
  let count = 0
  let failed = 0
  for (;;) {
    const rows = await rpc('relay_archive_page',{p_after:cursor,p_limit:50})
    if (!Array.isArray(rows)) throw Error('Invalid archive page.')
    if (!rows.length) break
    for (const row of rows) {
      if (typeof row.id !== 'string' || (cursor && row.id <= cursor)) throw Error('Invalid archive page order.')
      try {
        const acknowledge = () => rpc('relay_receipt',{p_actor:actor,p_item:row.id,p_role:'archive',p_sha256:row.sha256})
        if (await verifyExisting(root,row)) {
          await persistMetadata(root,row)
          await acknowledge()
        } else {
          const [item] = await rpc('relay_get',{p_item:row.id})
          if (!item || ['id','owner_id','kind','sha256','bytes'].some(key=>item[key] !== row[key]))
            throw Error('Archive item no longer matches the metadata.')
          await archiveItem(root,item,acknowledge)
        }
        count++
      } catch (error) {
        if (error.status === 401) throw error
        failed++
      }
      cursor = row.id
    }
  }
  if (failed) throw Error(count+' archived, '+failed+' failed. Failed items will be retried on the next pass.')
  return count
}
