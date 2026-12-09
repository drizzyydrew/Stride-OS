# StrideOS Pro trial reminders

The RevenueCat webhook queues verified App Store trial starts. A separate Supabase Cron call runs delivery every 15 minutes. Delivery uses the current RevenueCat subscription status and the user's confirmed StrideOS email address. The worker stops sending after the first 12 hours of day five and at least 24 hours before expiry.

- Deploy the migration and function with gateway JWT verification disabled for this function. The handler checks separate 32-character or longer bearer tokens for both routes.
- Configure the RevenueCat webhook for production App Store initial purchases. Use the function's root URL and the bearer token stored as `STRIDEOS_TRIAL_WEBHOOK_TOKEN`. Set `STRIDEOS_REVENUECAT_APP_ID` to the expected RevenueCat app.
- Configure the worker's `STRIDEOS_TRIAL_CRON_TOKEN`, RevenueCat subscription read key `STRIDEOS_TRIAL_REVENUECAT_READ_KEY` with only `customer_information:subscriptions:read`, verified Resend sender `STRIDEOS_TRIAL_EMAIL_FROM` and send-only key `STRIDEOS_TRIAL_RESEND_KEY`.
- Use Supabase Vault to store the worker bearer token for Cron. Schedule an HTTP POST to `/functions/v1/trial-reminders/deliver` every 15 minutes.
- Keep `STRIDEOS_TRIAL_EMAIL_ENABLED` off until the staging webhook and delivery exercise passes with an owned test recipient. Enable it for the production worker once the sender and schedule are verified.
