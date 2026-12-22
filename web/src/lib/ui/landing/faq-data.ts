// Shared FAQ item shape and schema.org FAQPage builder. Each page's FAQ list lives in its own
// module (home-faqs.ts, drift-faqs.ts, polling-faqs.ts) so the home page's first paint never
// bundles strings belonging to the dedicated tool pages.

export interface FaqItem {
  readonly id: string;
  readonly q: () => string;
  readonly a: () => string;
  readonly more?: string;
}

/** Builds a schema.org FAQPage node from the exact items rendered visibly on the page. */
export function faqSchema(items: readonly FaqItem[]): Record<string, unknown> {
  return {
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q(),
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a()
      }
    }))
  };
}
