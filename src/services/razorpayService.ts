import Razorpay from 'razorpay';
import crypto from 'crypto';

let razorpayInstance: Razorpay | null = null;

function getRazorpayInstance() {
  if (!razorpayInstance) {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be defined in environment variables');
    }

    razorpayInstance = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
  }
  return razorpayInstance;
}

export async function createCustomer(name: string, email: string) {
  try {
    const instance = getRazorpayInstance();
    return await instance.customers.create({
      name,
      email,
    });
  } catch (error) {
    console.error('Razorpay Create Customer Service Error:', error);
    throw error;
  }
}

export async function createSubscription(
  customerId: string,
  planId: string,
  totalCount: number = 12
) {
  try {
    const instance = getRazorpayInstance();
    return await (instance as any).subscriptions.create({
      plan_id: planId,
      customer_id: customerId,
      total_count: totalCount,
      quantity: 1,
      customer_notify: 1,
    });
  } catch (error) {
    console.error('Razorpay Create Subscription Service Error:', error);
    throw error;
  }
}

export async function cancelSubscription(subscriptionId: string) {
  try {
    const instance = getRazorpayInstance();
    return await (instance as any).subscriptions.cancel(subscriptionId);
  } catch (error) {
    console.error('Razorpay Cancel Subscription Service Error:', error);
    throw error;
  }
}

export function verifyWebhookSignature(
  body: string,
  signature: string,
  secret: string
): boolean {
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(body)
    .digest('hex');
  return expectedSignature === signature;
}

export default getRazorpayInstance;
