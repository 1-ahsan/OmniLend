import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { User } from "../src/system-foundations/authentication/domain/entities/User.js";
import { PostgresAuthRepository } from "../src/system-foundations/authentication/infrastructure/repositories/PostgresAuthRepository.js";
import CreateTenant from "../src/modules/organization-management/tenant/application/usecases/CreateTenant.js";

const id = randomUUID();
const routes = [
    ["GET", "/overview", "tenant:overview", "getOverview"],
    ["POST", "/", "tenant:create", "create"],
    ["GET", "/", "tenant:view", "getAll"],
    ["GET", "/" + id, "tenant:view", "getById"],
    ["PUT", "/" + id, "tenant:update", "update"],
    ["DELETE", "/" + id, "tenant:delete", "delete"],
    ["PATCH", "/" + id + "/suspend", "tenant:suspend", "suspend"],
    ["PATCH", "/" + id + "/activate", "tenant:activate", "activate"],
    ["PATCH", "/" + id + "/payment", "tenant:payment", "payment"]
];

test("tenant management authorization", async t => {
    const previous = { JWT_SECRET: process.env.JWT_SECRET, JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN };
    t.after(() => {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    process.env.JWT_SECRET = randomUUID();
    process.env.JWT_EXPIRES_IN = "15m";
    const { createTenantRoutes } = await import("../src/modules/organization-management/tenant/presentation/routers/TenantRouter.js");
    const { authorizationService } = await import("../src/system-foundations/authorization/index.js");
    const tokens = new TokenService();
    const users = new Map();
    function token(accountType, issued = Math.floor(Date.now() / 1000)) {
        const user = new User({ id: randomUUID(), account_type: accountType, token_version: 1,
            tenant_id: accountType === "platform_admin" ? null : id, must_change_password: false });
        users.set(user.id, user);
        return tokens.generateAccessToken({ ...user.identity(), token_version: 1, purpose: "access", iat: issued });
    }
    const admin = token("platform_admin");
    const tenants = ["tenant_owner", "tenant_manager", "tenant_user"].map(type => token(type));
    const expired = token("platform_admin", Math.floor(Date.now() / 1000) - 3600);
    const permissions = [...new Set(routes.map(route => route[2]))];
    let grants;
    t.mock.method(PostgresAuthRepository.prototype, "session", async claims => users.get(claims.id));
    t.mock.method(authorizationService.roleRepository, "findPermissionsByUserId", async () => grants);

    // Exercise Express routing and the real authentication and permission middleware without a listener.
    const router = createTenantRoutes(Object.fromEntries(routes.map(([, , , handler]) =>
        [handler, (req, res) => res.status(200).json({ handler })])));
    function request(method, url, bearer, allowed = permissions) {
        grants = allowed;
        return new Promise((resolve, reject) => {
            const headers = bearer ? { authorization: "Bearer " + bearer } : {};
            const req = { method, url, headers, body: { accountType: "platform_admin" } };
            const res = {
                status(code) { this.code = code; return this; },
                json(body) { resolve([this.code, body.handler]); }
            };
            router.handle(req, res, error => reject(error ?? new Error("Unmatched route")));
        });
    }

    for (const [method, path, permission, handler] of routes) {
        await t.test(method + " /api/tenant" + path, async () => {
            for (const bearer of [undefined, "invalid", expired])
                assert.deepEqual(await request(method, path, bearer), [401, undefined]);
            for (const bearer of tenants)
                assert.deepEqual(await request(method, path, bearer), [403, undefined]);
            for (const allowed of [[], permissions.filter(code => code !== permission)])
                assert.deepEqual(await request(method, path, admin, allowed), [403, undefined]);
            assert.deepEqual(await request(method, path, admin, [permission]), [200, handler]);
            if (["tenant:update", "tenant:suspend"].includes(permission)) {
                const other = permission === "tenant:update" ? "tenant:suspend" : "tenant:update";
                assert.deepEqual(await request(method, path, admin, [other]), [403, undefined]);
            }
        });
    }
});

test("registration retains its independent platform account check", async () => {
    await assert.rejects(new CreateTenant().execute({}, { accountType: "tenant_owner" }), { statusCode: 403 });
});
