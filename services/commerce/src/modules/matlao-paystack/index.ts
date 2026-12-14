import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import MatlaoPaystackService from "./service"

export default ModuleProvider(Modules.PAYMENT, { services: [MatlaoPaystackService] })
