import { fields } from "../domain/Person.js";

export class PersonController {
    constructor(service) { this.service = service; }
    search = async (req,res) => res.json(await this.service.search(req.user,req.query));
    byName = async (req,res) => {
        fields(req.body,["name","page","limit","relationship"]);
        const {name,...options} = req.body;
        res.json(await this.service.search(req.user,options,name));
    };
    lookup = async (req,res) => res.json({data:await this.service.lookup(req.user,req.body)});
    get = async (req,res) => res.json({data:await this.service.get(req.user,req.params.id,req.query)});
    relationships = async (req,res) => res.json({data:await this.service.relationships(req.user,req.params.id)});
}
