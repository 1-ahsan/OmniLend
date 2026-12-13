
export class Branch {
    constructor({
        id = null,
        tenantId,
        branchName,
        code,
        branchPhone = null,
        branchAddress = null,
        region = null,
        openingDate = null,
        createdAt = null
    }) {
        this.id = id;
        this.tenantId = tenantId;
        this.branchName = branchName;
        this.code = code;
        this.branchPhone = branchPhone;
        this.branchAddress = branchAddress;
        this.region = region;
        this.openingDate = openingDate;
        this.createdAt = createdAt;
    }
}
