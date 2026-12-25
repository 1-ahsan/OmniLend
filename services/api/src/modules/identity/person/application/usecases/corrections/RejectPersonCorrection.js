import { fields } from "../../../domain/Person.js";
import { PersonCorrection } from "../../../domain/PersonCorrection.js";

export class RejectPersonCorrection {
    async execute({repo,request,log},{body}) {
        fields(body,["version","reasonCode"]);
        const resolved = await repo.advance(request,"rejected",PersonCorrection.reason(body.reasonCode));
        await repo.clear(request.id);
        await log("rejected",resolved,request);
        return resolved;
    }
}
