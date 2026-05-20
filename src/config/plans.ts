export interface PlanBenefit {
  label: string;
  included: boolean;
}

export interface PlanDetails {
  id: string;
  name: string;
  price: string;
  interval: string;
  features: string[];
  benefits: PlanBenefit[];
  limits: {
    analysisCount: number;
    fileSizeMb: number;
  };
}

export const PLANS: Record<string, PlanDetails> = {
  free: {
    id: 'free',
    name: 'Free',
    price: '$0',
    interval: 'forever',
    features: [
      '5 AI Analyses per month',
      'Basic Data Insights',
      'CSV Upload Support',
      'Standard PDF Reports',
    ],
    benefits: [
      { label: '5 AI Analyses/mo', included: true },
      { label: 'Basic AI Model', included: true },
      { label: 'CSV Support', included: true },
      { label: 'Priority Support', included: false },
      { label: 'Custom Branding', included: false },
      { label: 'Advanced AI Insights', included: false },
    ],
    limits: {
      analysisCount: 5,
      fileSizeMb: 5,
    },
  },
  pro: {
    id: 'pro', // This should match the plan ID used in Razorpay if applicable, or we map it
    name: 'Pro',
    price: '$19',
    interval: 'month',
    features: [
      'Unlimited AI Analyses',
      'Advanced Data Science Insights',
      'Google Forms Integration',
      'Priority Support',
      'Professional PDF Reports with Customization',
    ],
    benefits: [
      { label: 'Unlimited AI Analyses', included: true },
      { label: 'Advanced AI Model', included: true },
      { label: 'CSV & Google Forms', included: true },
      { label: 'Priority Support', included: true },
      { label: 'Custom Branding', included: true },
      { label: 'Advanced AI Insights', included: true },
    ],
    limits: {
      analysisCount: 999999,
      fileSizeMb: 50,
    },
  },
};
