interface RazorpayHandlerResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  order_id: string;
  name: string;
  description: string;
  prefill: { name: string; email: string };
  theme: { color: string };
  handler: (response: RazorpayHandlerResponse) => void;
  modal: { ondismiss?: () => void };
}

interface RazorpayInstance {
  on: (event: string, cb: (err: unknown) => void) => void;
  open: () => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

let scriptLoaded = false;

export function loadRazorpayScript(): Promise<void> {
  if (scriptLoaded && window.Razorpay) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    if (document.querySelector('script[src*="razorpay"]')) {
      scriptLoaded = true;
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => {
      scriptLoaded = true;
      resolve();
    };
    script.onerror = () => reject(new Error('Failed to load Razorpay SDK'));
    document.body.appendChild(script);
  });
}

export function openRazorpayCheckout(params: {
  keyId: string;
  orderId: string;
  amountInRupees: number;
  currency?: string;
  description?: string;
  user?: { firstName?: string; lastName?: string; email?: string } | null;
  onSuccess: (response: RazorpayHandlerResponse) => void;
  onDismiss?: () => void;
  onFailure?: (err: unknown) => void;
}): RazorpayInstance {
  if (!window.Razorpay) {
    throw new Error('Razorpay SDK not loaded');
  }

  const options: RazorpayOptions = {
    key: params.keyId,
    amount: Math.round(params.amountInRupees * 100),
    currency: params.currency ?? 'INR',
    order_id: params.orderId,
    name: 'Rail Yatra',
    description: params.description ?? 'Train Ticket Booking',
    prefill: {
      name: params.user ? `${params.user.firstName ?? ''} ${params.user.lastName ?? ''}`.trim() : '',
      email: params.user?.email ?? '',
    },
    theme: { color: '#0B1220' },
    handler: params.onSuccess,
    modal: { ondismiss: params.onDismiss },
  };

  const rzp = new window.Razorpay(options);
  if (params.onFailure) {
    rzp.on('payment.failed', params.onFailure);
  }
  rzp.open();
  return rzp;
}
