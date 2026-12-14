import { defineConfig, loadEnv } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

// CETECH's own shop for Matlao (M-117). Medusa owns carts, checkout, holds and online
// orders; ERPNext owns stock on hand and the books, joined by the Commerce Bridge.
const production = process.env.NODE_ENV === "production"
const redisUrl = process.env.REDIS_URL

function required(name: string): string {
  const value = process.env[name]
  if (production && (!value || value === "change-me" || value === "supersecret")) {
    throw new Error(`${name} must be set to a real secret in production`)
  }
  return value || "supersecret"
}

const modules: Record<string, unknown>[] = []

if (process.env.PAYSTACK_SECRET_KEY) {
  modules.push({
    resolve: "@medusajs/medusa/payment",
    options: {
      providers: [
        {
          resolve: "./src/modules/matlao-paystack",
          id: "paystack",
          options: {
            secret_key: process.env.PAYSTACK_SECRET_KEY,
            callback_url: process.env.PAYSTACK_CALLBACK_URL,
          },
        },
      ],
    },
  })
}

// With Redis, events, workflows, cache and locks survive a restart and work across
// processes, which production needs. Without it (local work), Medusa's in-memory ones.
if (redisUrl) {
  modules.push(
    { resolve: "@medusajs/medusa/event-bus-redis", options: { redisUrl, jobOptions: { removeOnComplete: { age: 3600, count: 1000 }, removeOnFail: { age: 86400, count: 5000 } } } },
    { resolve: "@medusajs/medusa/workflow-engine-redis", options: { redis: { redisUrl } } },
    { resolve: "@medusajs/medusa/caching", options: { providers: [{ resolve: "@medusajs/caching-redis", id: "caching-redis", is_default: true, options: { redisUrl } }] } },
    { resolve: "@medusajs/medusa/locking", options: { providers: [{ resolve: "@medusajs/medusa/locking-redis", id: "locking-redis", is_default: true, options: { redisUrl } }] } },
  )
}

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    redisUrl,
    workerMode: (process.env.MEDUSA_WORKER_MODE as "shared" | "worker" | "server") || "shared",
    http: {
      storeCors: process.env.STORE_CORS || "http://localhost:3000",
      adminCors: process.env.ADMIN_CORS || "http://localhost:9000",
      authCors: process.env.AUTH_CORS || "http://localhost:9000",
      jwtSecret: required("JWT_SECRET"),
      cookieSecret: required("COOKIE_SECRET"),
    },
  },
  admin: {
    disable: process.env.MEDUSA_DISABLE_ADMIN === "true",
    backendUrl: process.env.MEDUSA_BACKEND_URL,
  },
  modules,
})
