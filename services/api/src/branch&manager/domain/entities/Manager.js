
export class Manager {
    constructor({
        id = null,
        tenantId,
        branchId = null,
        designationId,
        name,
        phone = null,
        cnic = null,
        email = null,
        salary = 0,
        bonus = 0,
        employmentStatus = "active",
        joiningDate = null,
        createdAt = null
    }) {
        this.id = id;
        this.tenantId = tenantId;
        this.branchId = branchId;
        this.designationId = designationId;
        this.name = name;
        this.phone = phone;
        this.cnic = cnic;
        this.email = email;
        this.salary = salary;
        this.bonus = bonus;
        this.employmentStatus = employmentStatus;
        this.joiningDate = joiningDate;
        this.createdAt = createdAt;
        
        // Every employee created through this entity is a manager.
        this.role = "manager";
    }
}
