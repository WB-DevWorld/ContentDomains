import PaystackPaymentProcessor from "medusa-payment-paystack/dist/services/paystack-payment-processor"
import { MedusaError, PaymentSessionStatus } from "@medusajs/framework/utils"
import type {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
} from "@medusajs/framework/types"
import { CHANNELS, chargeMatches, safeCallback, toSubunit } from "./checks"

type Options = { secret_key: string; callback_url?: string; disable_retries?: boolean; debug?: boolean }
type PaystackApi = { requestPaystackAPI(request: { path: string; method: string; body?: unknown }): Promise<{ status: boolean; message?: string; data: any }> }

/**
 * Paystack for CETECH's shop (M-117). The maintained community provider
 * (medusa-payment-paystack 2.1.1, reviewed 14 Dec 2026) does the Paystack calls,
 * webhooks and refunds. Matlao adds three things it lacks:
 * - it records the exact pesewas and currency each session asked for, and a paid
 *   transaction for any other amount or currency is refused, not captured;
 * - the hosted page offers MoMo and card only;
 * - the shopper returns to Matlao's shop (callback_url), not to Paystack's default.
 */
class MatlaoPaystackService extends PaystackPaymentProcessor {
  static identifier = "matlao-paystack"
  private readonly callbackUrl: string | undefined

  constructor(cradle: Record<string, unknown>, options: Options) {
    super(cradle, options)
    this.callbackUrl = safeCallback(options.callback_url)
  }

  private api(): PaystackApi {
    return (this as unknown as { paystack: PaystackApi }).paystack
  }

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const { data, amount, currency_code } = input
    const { email, session_id } = (data ?? {}) as { email?: string; session_id?: string }
    if (!email) throw new MedusaError(MedusaError.Types.INVALID_DATA, "An email address is needed to pay with Paystack")
    const subunit = toSubunit(amount)
    const currency = String(currency_code).toUpperCase()
    const result = await this.api().requestPaystackAPI({
      path: "/transaction/initialize",
      method: "POST",
      body: {
        amount: subunit,
        email,
        currency,
        channels: CHANNELS,
        callback_url: this.callbackUrl,
        metadata: JSON.stringify({ session_id, source: "matlao-shop" }),
      },
    })
    if (!result?.status) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `Paystack did not start the payment: ${result?.message ?? "no answer"}`)
    return {
      id: result.data.reference,
      status: PaymentSessionStatus.PENDING,
      data: {
        paystackTxRef: result.data.reference,
        paystackTxAccessCode: result.data.access_code,
        paystackTxAuthorizationUrl: result.data.authorization_url,
        matlaoAmount: subunit,
        matlaoCurrency: currency,
        session_id,
      },
    }
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const session = await this.initiatePayment(input as unknown as InitiatePaymentInput)
    return { data: session.data, status: session.status }
  }

  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const result = await super.authorizePayment(input)
    if (result.status !== PaymentSessionStatus.CAPTURED && result.status !== PaymentSessionStatus.AUTHORIZED) return result
    const tx = (result.data?.paystackTxData ?? {}) as Record<string, unknown>
    const check = chargeMatches(input.data as Record<string, unknown>, tx)
    if (!check.ok) {
      return { status: PaymentSessionStatus.ERROR, data: { ...result.data, matlaoRefused: check.reason } }
    }
    return result
  }
}

export default MatlaoPaystackService
