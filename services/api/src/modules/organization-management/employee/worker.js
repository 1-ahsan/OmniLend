import { setTimeout as sleep } from "node:timers/promises";
import { transferProcessor } from "./index.js";
import { pool } from "../../../config/database.js";

const stop = new AbortController();
for (const signal of ["SIGINT","SIGTERM"]) process.once(signal,()=>stop.abort());
while (!stop.signal.aborted) {
    try {
        await transferProcessor.runOnce();
    } catch (error) {
        console.error("Transfer polling failed",error.code ?? error.name);
    }
    await sleep(15000,null,{signal:stop.signal}).catch(()=>{});
}
await pool.end();
