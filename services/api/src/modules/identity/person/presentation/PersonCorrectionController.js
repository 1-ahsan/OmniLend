export class PersonCorrectionController {
    constructor(service) { this.service = service; }

    handle = action => async (req,res) => {
        const data = await this.service.execute(req.user,action,{
            id:req.params.id,body:req.body,query:req.query
        });
        res.status(action==="create" ? 201 : 200).json({data});
    };
}
