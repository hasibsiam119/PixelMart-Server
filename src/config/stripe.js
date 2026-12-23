import Stripe from "stripe";

let stripe;

export function getStripe() {
  if (stripe) return stripe;

  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("STRIPE_SECRET_KEY is not configured");
  }

  // The secret key must stay on the server
  stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  return stripe;
}
