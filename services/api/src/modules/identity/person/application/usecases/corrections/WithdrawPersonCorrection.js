import { fields } from "../../../domain/Person.js";

export class WithdrawPersonCorrection {
    async execute({repo,request,log},{body}) {
        fields(body,["version"]);
        const resolved = await repo.advance(request,"withdrawn");
        await repo.clear(request.id);
        await log("withdrawn",resolved,request);
        return resolved;
    }
}
