export class CustomerController {
    constructor(service) { this.service = service; }
    get = async (req,res) => res.json({data:await this.service.get(req.user,req.params.id)});
}
