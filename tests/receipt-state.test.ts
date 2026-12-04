// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { it,expect } from "vitest";
import { markReceived,receiptNeeded } from "../src/features/tracks/db";
it("acknowledges old cached batches once and retains acknowledgement across unchanged polls",async()=>{
 await markReceived("receipt-account","partner","item","hash");
 expect(await receiptNeeded("receipt-account","item","hash")).toBe(true);
 await markReceived("receipt-account","partner","item","hash",true);
 expect(await receiptNeeded("receipt-account","item","hash")).toBe(false);
 expect(await receiptNeeded("other-account","item","hash")).toBe(true);
});
