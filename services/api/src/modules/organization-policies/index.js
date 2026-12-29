import CompensationService from "./application/services/CompensationService.js";
import MonthlySalary from "./application/usecases/bonus/MonthlySalary.js";
import PostgresCompensationRepository from "./infrastructure/repositories/PostgresCompensationRepository.js";
import { createMonthlySalaryRouter } from "./presentation/routers/monthlySalaryRouter.js";
import { createSaleApprovalPolicyRouter } from "./presentation/routers/saleApprovalPolicyRouter.js";
import { GetSaleApprovalPolicy, SetSaleApprovalPolicy } from "./application/usecases/commercial/SaleApprovalPolicy.js";
import PostgresSaleApprovalPolicyRepository from "./infrastructure/repositories/PostgresSaleApprovalPolicyRepository.js";
import { pool } from "../../config/database.js";
import { PostgresUnitOfWork } from "../../config/PostgresUnitOfWork.js";
import { authorize, authorizationService } from "../../system-foundations/authorization/index.js";
import { auditLogService } from "../../shared/audit-logging/index.js";
import { notificationService } from "../../shared/notifications/index.js";
import PostgresDesignationRepository from "./infrastructure/repositories/PostgresDesignationRepository.js";
import OrganizationPolicyService from "./application/services/OrganizationPolicyService.js";
import DesignationController from "./presentation/controllers/DesignationController.js";
import { createDesignationRouter } from "./presentation/routers/designationRouter.js";
import CreateDesignation from "./application/usecases/designation/CreateDesignation.js";
import UpdateDesignation from "./application/usecases/designation/UpdateDesignation.js";
import DeactivateDesignation from "./application/usecases/designation/DeactivateDesignation.js";
import ReactivateDesignation from "./application/usecases/designation/ReactivateDesignation.js";
import ListDesignations from "./application/usecases/designation/ListDesignations.js";
import GetDesignationById from "./application/usecases/designation/GetDesignationById.js";

import PostgresPolicyRepository from "./infrastructure/repositories/PostgresPolicyRepository.js";
import PolicyController from "./presentation/controllers/PolicyController.js";
import { createPolicyRouter } from "./presentation/routers/policyRouter.js";
import GetApplicablePolicy from "./application/usecases/policy/GetApplicablePolicy.js";
import GetSalaryPolicy from "./application/usecases/policy/GetSalaryPolicy.js";
import ListPolicies from "./application/usecases/policy/ListPolicies.js";
import PublishPolicy from "./application/usecases/policy/PublishPolicy.js";
import ResetSalaryPolicy from "./application/usecases/policy/ResetSalaryPolicy.js";
import RemoveBranchOverride from "./application/usecases/policy/RemoveBranchOverride.js";

import PostgresCalendarRepository from "./infrastructure/repositories/PostgresCalendarRepository.js";
import CalendarController from "./presentation/controllers/CalendarController.js";
import { createCalendarRouter } from "./presentation/routers/calendarRouter.js";
import ReadAttendancePolicies from "./application/usecases/calendar/ReadAttendancePolicies.js";
import ResetAttendancePolicy from "./application/usecases/calendar/ResetAttendancePolicy.js";
import PublishAttendancePolicy from "./application/usecases/calendar/PublishAttendancePolicy.js";
import ReadHolidays from "./application/usecases/calendar/ReadHolidays.js";
import CreateHoliday from "./application/usecases/calendar/CreateHoliday.js";
import CancelHoliday from "./application/usecases/calendar/CancelHoliday.js";

import PostgresBonusPolicyRepository from "./infrastructure/repositories/PostgresBonusPolicyRepository.js";
import BonusPolicyController from "./presentation/controllers/BonusPolicyController.js";
import { createBonusPolicyRouter } from "./presentation/routers/bonusPolicyRouter.js";
import GetApplicableBonusPolicies from "./application/usecases/bonus/GetApplicableBonusPolicies.js";
import GetBonusPolicy from "./application/usecases/bonus/GetBonusPolicy.js";
import ListBonusPolicies from "./application/usecases/bonus/ListBonusPolicies.js";
import PublishBonusPolicy from "./application/usecases/bonus/PublishBonusPolicy.js";
import ResetBonusPolicy from "./application/usecases/bonus/ResetBonusPolicy.js";
import DiscontinueBonusPolicy from "./application/usecases/bonus/DiscontinueBonusPolicy.js";

import ParticipationLimitService from "./application/services/ParticipationLimitService.js";
import PostgresParticipationLimitRepository from "./infrastructure/repositories/PostgresParticipationLimitRepository.js";
import GetParticipationLimits from "./application/usecases/participation/GetParticipationLimits.js";
import ListParticipationLimits from "./application/usecases/participation/ListParticipationLimits.js";
import PublishParticipationLimits from "./application/usecases/participation/PublishParticipationLimits.js";
import ParticipationLimitController from "./presentation/controllers/ParticipationLimitController.js";
import { CommercialPolicyService } from "./application/services/CommercialPolicyService.js";
import PostgresCommercialPolicyRepository from "./infrastructure/repositories/PostgresCommercialPolicyRepository.js";
import GetCommercialPolicy from "./application/usecases/commercial/GetCommercialPolicy.js";
import ListCommercialPolicies from "./application/usecases/commercial/ListCommercialPolicies.js";
import PublishCommercialPolicy from "./application/usecases/commercial/PublishCommercialPolicy.js";
import { createParticipationLimitRouter, createVersionedPolicyRouter } from "./presentation/routers/participationLimitRouter.js";

const bonuses = new PostgresBonusPolicyRepository(pool);
const calendar = new PostgresCalendarRepository(pool);
const policies = new PostgresPolicyRepository(pool);
const repository = new PostgresDesignationRepository(pool);
const unitOfWork = new PostgresUnitOfWork(pool);
export const organizationPolicyService = new OrganizationPolicyService(repository, policies, calendar, bonuses, authorizationService);
const participationRepository = new PostgresParticipationLimitRepository();
export const participationLimitService = new ParticipationLimitService(participationRepository);
const participationDependencies = {
    repository: participationRepository, participation: participationLimitService,
    designations: repository, service: organizationPolicyService, unitOfWork,
    audit: auditLogService, notifications: notificationService
};
export const participationLimitRouter = createParticipationLimitRouter(new ParticipationLimitController({
    get: new GetParticipationLimits(participationDependencies),
    list: new ListParticipationLimits(participationDependencies),
    publish: new PublishParticipationLimits(participationDependencies)
}), authorize);

const designationDependencies = [repository, unitOfWork, auditLogService, notificationService, organizationPolicyService];
const pricingRepository = new PostgresCommercialPolicyRepository("commercial-pricing");
const durationRepository = new PostgresCommercialPolicyRepository("installment-duration");
export const commercialPolicyService = new CommercialPolicyService(pricingRepository, durationRepository);

function commercialRouter(resource, policyRepository) {
    const dependencies = {
        resource, repository: policyRepository,
        designations: repository, service: organizationPolicyService, unitOfWork,
        audit: auditLogService, notifications: notificationService
    };
    return createVersionedPolicyRouter(resource, new ParticipationLimitController({
        get: new GetCommercialPolicy(dependencies),
        list: new ListCommercialPolicies(dependencies),
        publish: new PublishCommercialPolicy(dependencies)
    }), authorize);
}

export const commercialPricingRouter = commercialRouter("commercial-pricing", pricingRepository);
export const installmentDurationRouter = commercialRouter("installment-duration", durationRepository);

const controller = new DesignationController({
    create: new CreateDesignation(...designationDependencies),
    update: new UpdateDesignation(...designationDependencies),
    deactivate: new DeactivateDesignation(...designationDependencies),
    reactivate: new ReactivateDesignation(...designationDependencies),
    list: new ListDesignations(...designationDependencies),
    getById: new GetDesignationById(...designationDependencies)
});
export const designationRouter = createDesignationRouter(controller, authorize);

function policyRouter(resource) {
    const dependencies = {
        repository: policies, designations: repository, service: organizationPolicyService,
        unitOfWork, audit: auditLogService, notifications: notificationService
    };
    const remove = new RemoveBranchOverride(resource, dependencies);
    const handlers = new PolicyController({
        list: new ListPolicies(resource, dependencies),
        applicable: new GetApplicablePolicy(resource, dependencies),
        get: new GetSalaryPolicy(resource, dependencies),
        publish: new PublishPolicy(resource, dependencies),
        reset: resource === "salary-policy" ? new ResetSalaryPolicy(resource, dependencies) : remove,
        remove
    });
    return createPolicyRouter(resource, handlers, authorize);
}

export const salaryPolicyRouter = policyRouter("salary-policy");
export const managerLimitRouter = policyRouter("manager-limit");

const calendarDependencies = {
    calendar, designations: repository, service: organizationPolicyService,
    unitOfWork, audit: auditLogService, notifications: notificationService
};
const publish = new PublishAttendancePolicy("attendance-policy", calendarDependencies);
export const attendancePolicyRouter = createCalendarRouter("attendance-policy", new CalendarController(
    new ReadAttendancePolicies("attendance-policy", calendarDependencies), publish, publish,
    new ResetAttendancePolicy("attendance-policy", calendarDependencies)
), authorize);
export const holidayRouter = createCalendarRouter("holiday", new CalendarController(
    new ReadHolidays("holiday", calendarDependencies),
    new CreateHoliday("holiday", calendarDependencies),
    new CancelHoliday("holiday", calendarDependencies)
), authorize);

const bonusDependencies = {
    repository: bonuses, designations: repository, service: organizationPolicyService,
    unitOfWork, audit: auditLogService, notifications: notificationService
};
export const bonusPolicyRouter = createBonusPolicyRouter(new BonusPolicyController({
    get: new GetBonusPolicy(bonusDependencies),
    applicable: new GetApplicableBonusPolicies(bonusDependencies),
    list: new ListBonusPolicies(bonusDependencies),
    publish: new PublishBonusPolicy(bonusDependencies),
    reset: new ResetBonusPolicy(bonusDependencies),
    discontinue: new DiscontinueBonusPolicy(bonusDependencies)
}), authorize);

const approvalDependencies = {
    resource: "sale-policy", repository: new PostgresSaleApprovalPolicyRepository(),
    designations: repository, service: organizationPolicyService, unitOfWork,
    audit: auditLogService, notifications: notificationService
};
export const saleApprovalPolicyRouter = createSaleApprovalPolicyRouter(
    new GetSaleApprovalPolicy(approvalDependencies), new SetSaleApprovalPolicy(approvalDependencies), authorize);

const compensationDependencies = {...bonusDependencies, repository:new PostgresCompensationRepository()};
export const compensationService = new CompensationService(compensationDependencies);
export const monthlySalaryRouter = createMonthlySalaryRouter(
    new MonthlySalary(compensationDependencies, compensationService), authorize);
