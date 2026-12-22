import { m } from '$lib/paraglide/messages.js';
import type { FaqItem } from './faq-data';

export const HOME_FAQS: readonly FaqItem[] = [
  { id: 'not-detected', q: m.home_faq_1_q, a: m.home_faq_1_a, more: '/help/not-detected' },
  { id: 'drift', q: m.home_faq_2_q, a: m.home_faq_2_a, more: '/help/sticks#drift' },
  { id: 'webhid', q: m.home_faq_3_q, a: m.home_faq_3_a, more: '/help/sources#webhid' },
  { id: 'dualsense', q: m.home_faq_4_q, a: m.home_faq_4_a, more: '/help/trigger-test' },
  { id: 'privacy', q: m.home_faq_5_q, a: m.home_faq_5_a, more: '/privacy' },
  { id: 'mobile', q: m.home_faq_6_q, a: m.home_faq_6_a, more: '/help/compatibility#phones' }
];
