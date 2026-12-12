import { useState } from "react";
import { ArrowUpRight, Check, CreditCard, QrCode } from "lucide-react";
import { Link } from "react-router-dom";

const plans = [
  { name: "Free", monitors: "5 monitors", monthly: 0, features: ["5-minute checks", "Website availability", "Basic incident history"] },
  { name: "Starter", monitors: "25 monitors", monthly: 19, features: ["1-minute checks", "TLS certificate expiry", "Incident email alerts"], urls: [import.meta.env.VITE_CHECKOUT_STARTER_MONTHLY, import.meta.env.VITE_CHECKOUT_STARTER_YEARLY] },
  { name: "Professional", monitors: "100 monitors", monthly: 79, features: ["30-second checks", "Team workflows", "Reports and integrations"], urls: [import.meta.env.VITE_CHECKOUT_PRO_MONTHLY, import.meta.env.VITE_CHECKOUT_PRO_YEARLY] },
  { name: "Business", monitors: "500 monitors", monthly: 249, features: ["Multi-team access", "Advanced alert policies", "Priority support"], urls: [import.meta.env.VITE_CHECKOUT_BUSINESS_MONTHLY, import.meta.env.VITE_CHECKOUT_BUSINESS_YEARLY] },
  { name: "Enterprise", monitors: "Custom monitor capacity", monthly: null, features: ["Custom retention", "Security and SSO review", "Deployment options"] },
];

function hostedCheckout(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      ["buy.stripe.com", "rzp.io", "pages.razorpay.com"].includes(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const billingEmail = String(import.meta.env.VITE_BILLING_EMAIL || "").trim();
const billingContact = /^[A-Z0-9._+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(billingEmail) ? `mailto:${billingEmail}` : "/contact";
const planButton = "mt-6 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-center text-sm font-semibold";

export default function PublicPricingPage() {
  const [yearly, setYearly] = useState(false);
  return (
    <section className="bg-[#f5f7fb] px-5 py-16 lg:px-8 lg:py-24">
      <div className="mx-auto max-w-[1240px]">
        <header className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-bold uppercase tracking-[.17em] text-emerald-700">Plans that scale with you</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl">Choose your monitoring footprint.</h1>
          <p className="mt-4 text-slate-600">Start with website uptime checks, then compare capacity and alerting options for larger teams.</p>
        </header>
        <div role="group" aria-label="Billing interval" className="mx-auto mt-8 flex w-fit gap-1 rounded-xl border border-slate-200 bg-white p-1">
          {[false, true].map((annual) => (
            <button type="button" key={String(annual)} aria-pressed={yearly === annual} onClick={() => setYearly(annual)}
              className={`rounded-lg px-5 py-2 text-sm font-semibold ${yearly === annual ? "bg-slate-950 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
              {annual ? "Yearly" : "Monthly"}
            </button>
          ))}
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {plans.map((plan) => {
            const highlighted = plan.name === "Professional";
            const checkout = hostedCheckout(plan.urls?.[yearly ? 1 : 0]);
            const amount = plan.monthly === null ? null : yearly ? Math.round(plan.monthly * 12 * 80) / 100 : plan.monthly;
            return (
              <article key={plan.name} className={`rounded-2xl border bg-white p-5 ${highlighted ? "border-emerald-500 shadow-lg shadow-emerald-950/10" : "border-slate-200"}`}>
                <h2 className="text-lg font-bold text-slate-950">{plan.name}</h2>
                <p className="mt-1 text-sm text-slate-600">{plan.monitors}</p>
                <p className="mt-5 text-3xl font-bold tracking-tight text-slate-950">
                  {amount === null ? "Custom" : dollars.format(amount)}
                  {amount > 0 && <span className="text-sm font-medium text-slate-500">{yearly ? " / year" : " / month"}</span>}
                </p>
                <p className="mt-1 min-h-5 text-xs text-slate-500">{amount === null ? "Quoted to your needs" : amount === 0 ? "No payment required" : checkout ? "See final amount at checkout" : "Example price · checkout pending"}</p>
                {plan.monthly === 0 ? <Link to="/register" className={`${planButton} border border-slate-200 text-slate-900 hover:bg-slate-50`}>Start free</Link>
                  : checkout ? <a href={checkout} className={`${planButton} bg-emerald-400 text-slate-950 hover:bg-emerald-300`}>Open checkout <ArrowUpRight className="h-4 w-4" /></a>
                  : <a href={billingContact} className={`${planButton} border border-slate-200 text-slate-900 hover:bg-slate-50`}>{amount === null ? "Contact sales" : "Ask about this plan"}</a>}
                <ul className="mt-6 space-y-3 border-t border-slate-100 pt-5">
                  {plan.features.map((feature) => <li key={feature} className="flex gap-2 text-sm text-slate-700"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />{feature}</li>)}
                </ul>
              </article>
            );
          })}
        </div>
        <p className="mt-5 text-center text-sm text-slate-600">Plan limits are proposed. Paid upgrades are confirmed manually.</p>
        <section aria-labelledby="payment-options" className="mt-12 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 id="payment-options" className="text-xl font-bold text-slate-950">Payment options</h2>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-5">
              <h3 className="flex items-center gap-2 font-semibold text-slate-950"><CreditCard className="h-5 w-5 text-emerald-700" />Hosted checkout</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">When a plan’s checkout is available, its button opens the payment provider to confirm the amount, currency, and payment method.</p>
            </div>
            <details className="rounded-xl border border-slate-200 p-5">
              <summary className="cursor-pointer font-semibold text-slate-950"><QrCode className="mr-2 inline h-5 w-5 text-emerald-700" />UPI for an approved invoice</summary>
              <p className="mt-3 text-sm leading-6 text-slate-600">Use the invoice amount in INR. Before sending, confirm that the payee in your UPI app matches the invoice. The payment is confirmed manually.</p>
              <img src="/nexwatch-upi.jpeg" alt="UPI payment QR code for an approved NEXWATCH invoice" width="808" height="780" loading="lazy" className="mt-4 h-auto w-56 max-w-full rounded-lg border border-slate-200" />
            </details>
          </div>
        </section>
      </div>
    </section>
  );
}
