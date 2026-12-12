import { useEffect } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

const posts = [
  {
    slug: "website-uptime-monitoring-guide",
    category: "Website uptime",
    title: "How to set up a website uptime monitor",
    summary: "Choose a public URL, check interval, timeout, and expected response that reflect what your visitors need.",
    sections: [
      ["Choose a URL that represents the service", "Monitor the public HTTPS page or endpoint your customers depend on. A homepage can be healthy while a separate checkout or booking page fails, so monitor those critical public paths separately. Only add sites you own or have permission to monitor."],
      ["Pick the expected response", "For a page that should load directly, HTTP 200 is a reasonable starting point. If your address is intended to redirect, monitor the final address or explicitly configure the expected response. A probe evaluates the request you configured."],
      ["Set timing and review check history", "Set the interval according to how quickly you want a failure detected. Give the request a timeout that leaves room for normal variation. Review latency and error history before tightening the settings."]
    ],
    capability: "/website-monitoring",
  },
  {
    slug: "ssl-certificate-monitoring-guide",
    category: "HTTPS and TLS",
    title: "How to monitor TLS certificate expiry and hostname errors",
    summary: "Check the certificate presented to visitors and understand what expiry, trust, and hostname errors tell you.",
    sections: [
      ["Monitor the public hostname", "Add the exact HTTPS hostname that visitors use, including the subdomain. TLS certificates can cover several names. The certificate on the apex domain can differ from the certificate served on www or on an application subdomain."],
      ["Review certificate validity before a renewal", "Record the expiry date, issuer, and owner of the certificate renewal process. After renewal, look for a new expiry date in NEXWATCH so you confirm what the public endpoint is serving."],
      ["Respond to a hostname or trust error", "Check the hostname and the certificate names first. Then check where TLS terminates and whether the edge or reverse proxy has the intended certificate and chain. After a change, run the website check again."]
    ],
    capability: "/ssl-monitoring",
  },
  {
    slug: "website-downtime-email-alerts",
    category: "Incident response",
    title: "How to use website downtime and recovery emails",
    summary: "Use the reported URL, failure, and timestamps to decide what to check first during a website outage.",
    sections: [
      ["Read the recorded failure", "Open the incident and start with the affected URL and the reported probe result. A timeout, unexpected HTTP status, or DNS failure points to a different part of the request path. Use the observation to choose the next check."],
      ["Use a single incident timeline", "An outage opens one incident. Repeated failed checks remain part of that incident. A later successful check resolves it and records the observed duration between detection and recovery."],
      ["Confirm the alert recipient", "When email delivery is configured, NEXWATCH sends outage and recovery messages to the registered account that created the monitor. Open the alert’s incident link and sign in with that account to review the details."]
    ],
    capability: "/website-monitoring",
  },
];

export default function PublicBlogPage({ slug }: { slug?: string }) {
  const post = posts.find((item) => item.slug === slug);
  const title = post?.title ?? (slug ? "Article unavailable" : "Website monitoring guides");
  const description = post?.summary ?? "Practical NEXWATCH guides for website uptime, TLS certificates, and incident alerts.";
  useEffect(() => {
    const previousTitle = document.title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const previousDescription = meta?.content;
    const tag = document.createElement(post || !slug ? "link" : "meta");
    if (tag instanceof HTMLLinkElement) {
      tag.rel = "canonical";
      tag.href = `https://nexwatch-eight.vercel.app/blog${post ? `/${post.slug}` : ""}`;
    } else {
      tag.name = "robots";
      tag.content = "noindex";
    }
    document.title = `${title} | NEXWATCH`;
    if (meta) meta.content = description;
    document.head.appendChild(tag);
    return () => {
      document.title = previousTitle;
      if (meta) meta.content = previousDescription ?? "";
      tag.remove();
    };
  }, [description, post, slug, title]);
  return (
    <section className="min-h-[60vh] px-5 py-16 lg:px-8 lg:py-24">
      <div className={`mx-auto ${post ? "max-w-3xl" : "max-w-[1080px]"}`}>
        {slug && <Link to="/blog" className="mb-7 inline-flex items-center gap-2 text-sm font-semibold text-emerald-800"><ArrowLeft className="h-4 w-4" />All guides</Link>}
        <p className="text-xs font-bold uppercase tracking-[.17em] text-emerald-800">{post?.category ?? "NEXWATCH blog"}</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl">{title}</h1>
        {slug && !post ? <p className="mt-4 text-slate-600">Browse the guides to find a published article.</p> : <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600">{description}</p>}
        {post ? (
          <article className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 sm:p-9">
            {post.sections.map(([heading, content]) => (
              <section key={heading} className="mb-8 last:mb-0">
                <h2 className="text-xl font-bold text-slate-950">{heading}</h2>
                <p className="mt-3 leading-7 text-slate-700">{content}</p>
              </section>
            ))}
            <Link to={post.capability} className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-emerald-800">Explore this monitoring tool <ArrowRight className="h-4 w-4" /></Link>
          </article>
        ) : !slug && (
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {posts.map((item) => (
              <article key={item.slug} className="rounded-2xl border border-slate-200 bg-white p-6">
                <p className="text-xs font-semibold text-emerald-800">{item.category}</p>
                <h2 className="mt-3 text-xl font-bold text-slate-950"><Link to={`/blog/${item.slug}`}>{item.title}</Link></h2>
                <p className="mt-3 text-sm leading-6 text-slate-600">{item.summary}</p>
                <Link to={`/blog/${item.slug}`} aria-label={`Read guide: ${item.title}`} className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-emerald-800">Read guide <ArrowRight className="h-4 w-4" /></Link>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
