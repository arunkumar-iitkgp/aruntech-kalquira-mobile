/**
 * Vercel entry point. Every route lives on the one Express app in ../app.mjs,
 * so a single function serves the API, the hosted checkout page and the
 * Razorpay webhook. vercel.json rewrites all paths here.
 */
import { app } from '../app.mjs';

export default app;
