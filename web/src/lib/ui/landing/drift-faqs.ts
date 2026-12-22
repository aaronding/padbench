import { m } from '$lib/paraglide/messages.js';
import type { FaqItem } from './faq-data';

export const DRIFT_FAQS: readonly FaqItem[] = [
  { id: 'release', q: m.drift_faq_1_q, a: m.drift_faq_1_a, more: '/help/sticks#drift' },
  { id: 'high', q: m.drift_faq_2_q, a: m.drift_faq_2_a, more: '/help/sticks#drift' },
  { id: 'dead-zone', q: m.drift_faq_3_q, a: m.drift_faq_3_a, more: '/help/sticks#dead-zone' },
  { id: 'new-pad', q: m.drift_faq_4_q, a: m.drift_faq_4_a, more: '/help/sticks#drift' },
  { id: 'circularity', q: m.drift_faq_5_q, a: m.drift_faq_5_a, more: '/help/sticks#edge' },
  { id: 'magnetic', q: m.drift_faq_6_q, a: m.drift_faq_6_a, more: '/help/sticks' }
];
