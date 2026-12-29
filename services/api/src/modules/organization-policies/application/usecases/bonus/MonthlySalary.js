import { check } from "../../../domain/entities/Designation.js";
import { id, keys } from "../../validators/DesignationValidator.js";
import { date } from "../../validators/CalendarValidator.js";

export default class MonthlySalary {
    constructor(dependencies, compensation) {
        Object.assign(this,dependencies,{compensation});
    }

    execute(user, params, settle = false, body = {}) {
        const employee = id(params.employeeId);
        const month = date(params.month + "-01");
        keys(body,settle ? ["expectedBase","expectedBonus"] : []);
        return this.unitOfWork.execute(async client => {
            const actor = settle
                ? await this.service.writeActor(user,"salary-policy","manage",client)
                : await this.designations.actor(user,"view",client,"salary-policy");
            check(actor.owner,403,"Owner required");
            const context = {actor,client};
            const businessDay = instant => this.service.getTenantBusinessDate(actor.tenantId,instant,client);
            check(params.month < (await businessDay(null)).slice(0,7),409,"Month still open");
            const history = await this.repository.salaryHistory(context,employee);
            let salary;
            for (const row of history) {
                if ((await businessDay(row.effective_at)).slice(0,7) <= params.month) {
                    salary = row;
                    break;
                }
            }
            check(salary,409,"No salary history at month end");
            const quote = await this.repository.preview(context,employee,month,salary);
            if (!settle) return quote;
            check(body.expectedBase === quote.base_salary && body.expectedBonus === quote.bonus_paid,
                409,"Refresh salary preview");
            const paid = await this.repository.settle(context,quote);
            await this.compensation.record(context,"monthly-salary","settled",paid);
            return paid;
        });
    }
}
