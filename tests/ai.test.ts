import { it, expect } from "vitest";
import {
  validateSummaryRequest,
  readLimitedBody,
  buildDiaryInput,
  buildAllDiaryChunks,
} from "../supabase/functions/diary-summary/policy";
it("requires explicit transfer acknowledgement", () =>
  expect(() =>
    validateSummaryRequest({ ids: [crypto.randomUUID()] }),
  ).toThrow());
it("rejects duplicate ids and over-limit requests", () => {
  const id = crypto.randomUUID();
  expect(() =>
    validateSummaryRequest({ ids: [id, id], acknowledged: true }),
  ).toThrow();
  expect(() =>
    validateSummaryRequest({
      ids: Array.from({ length: 31 }, () => crypto.randomUUID()),
      acknowledged: true,
    }),
  ).toThrow();
});
it("only permits own diary records and never includes media", () => {
  const id = crypto.randomUUID(),
    r = {
      id,
      owner_id: "me",
      kind: "diary",
      deleted_at: null,
      payload: {
        title: "今天",
        content: "散步",
        media: [{ path: "private.jpg" }],
      },
    };
  expect(buildDiaryInput([r], [id], "me")).not.toContain("private.jpg");
  expect(() =>
    buildDiaryInput([{ ...r, owner_id: "partner" }], [id], "me"),
  ).toThrow();
});
it("rejects missing and oversized diary data", () => {
  const id = crypto.randomUUID();
  expect(() => buildDiaryInput([], [id], "me")).toThrow();
  expect(() =>
    buildDiaryInput(
      [
        {
          id,
          owner_id: "me",
          kind: "diary",
          deleted_at: null,
          payload: { title: "长文", content: "字".repeat(24001) },
        },
      ],
      [id],
      "me",
    ),
  ).toThrow();
});
it("limits streamed request bodies even without a Content-Length header", async () => {
  const request = new Request("https://example.test", {
    method: "POST",
    body: "x".repeat(8001),
  });
  await expect(readLimitedBody(request, 8000)).rejects.toThrow("请求过大");
});

it('all mode requires consent and preserves every readable diary across chunks',()=>{
 expect(()=>validateSummaryRequest({scope:'all'})).toThrow();
 expect(validateSummaryRequest({scope:'all',acknowledged:true})).toBeNull();
 const rows=Array.from({length:40},(_,i)=>({id:String(i),owner_id:i%2?'partner':'me',kind:'diary',deleted_at:null,payload:{title:'记录'+i,content:'字'.repeat(800)}}));
 const parts=buildAllDiaryChunks(rows,'me');
 expect(parts.length).toBeGreaterThan(1);
 expect(parts.join('')).toContain('记录39');
 expect(parts.join('')).toContain('伴侣');
 expect(()=>buildAllDiaryChunks([{...rows[0],payload:{content:'字'.repeat(120001)}}],'me')).toThrow('尚未发送');
});
