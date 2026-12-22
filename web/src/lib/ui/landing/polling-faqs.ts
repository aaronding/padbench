import { m } from '$lib/paraglide/messages.js';
import type { FaqItem } from './faq-data';

export const POLLING_FAQS: readonly FaqItem[] = [
  {
    id: 'gamepad-api',
    q: m.polling_faq_1_q,
    a: m.polling_faq_1_a,
    more: '/help/polling-rate#not-measurable'
  },
  { id: 'timing', q: m.polling_faq_2_q, a: m.polling_faq_2_a, more: '/help/polling-rate#timing' },
  {
    id: 'bluetooth',
    q: m.polling_faq_3_q,
    a: m.polling_faq_3_a,
    more: '/help/reports#connections'
  },
  {
    id: 'state-changes',
    q: m.polling_faq_4_q,
    a: m.polling_faq_4_a,
    more: '/help/polling-rate#state-changes'
  },
  { id: 'latency', q: m.polling_faq_5_q, a: m.polling_faq_5_a, more: '/help/polling-rate#latency' },
  { id: 'xbox', q: m.polling_faq_6_q, a: m.polling_faq_6_a, more: '/help/compatibility#features' }
];
