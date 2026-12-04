# Fescue member app

Members install the club from `/app`, sign in, and tap **Turn on notifications** on the dashboard. The **Club notifications** switch in Account controls just that device. On iPhone or iPad, open the Home Screen app on iOS/iPadOS 16.4 or later before requesting permission.

In **Admin → Events**, use **Notify members** beside an event to open its announcement, or **Send announcement** to compose a closure or schedule change. Preview the title, message, destination, distinct member count and device count before confirming. Recent sends show the administrator, time, message and push-service results. An accepted notification can still be silenced by a member’s operating system or Focus settings.

## To turn it on

1. Merge through the existing workflow. The staging migration runs on `main` and the production migration runs on `production`. The migration creates the device subscriptions and send log.
2. Generate a separate persistent key pair for each environment with `pnpm exec web-push generate-vapid-keys`. Keep the private key in the hosting provider’s secret settings.
3. In the corresponding Railway **staging** or **production** service, set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (a monitored `mailto:` address). Redeploy. Missing or invalid configuration hides the push UI. Installation remains available.
4. Test from the installed staging app before enabling production. Keep each environment’s keys stable. Changing them requires members to register their devices again.

## Testing with a fresh demo

Use a dedicated Supabase project and apply the repository migrations in order. Supply the fresh project URL and service-role key only to the isolated deployment. The guarded [seeder](../../bin/seed-member-app-demo.mjs) creates two fake users, one with admin rights, and two upcoming events. It accepts a loopback target or the exact new project reference and rejects unrelated users or events. Generate distinct passwords for each demo and keep them outside Git.

Set `NEXT_PUBLIC_MEMBER_APP_DEMO=1`, a stable HTTPS `NEXT_PUBLIC_APP_URL`, and demo-specific VAPID and Supabase settings. Keep live integrations unset. For Google sign-in, enable Google in the demo Supabase Auth settings, register the demo project’s `/auth/v1/callback` URL on a Google Web OAuth client and allow the stable website’s `/auth/callback` redirect (including its `next` query) in Supabase. Use a designated test Google identity with a matching active demo member.

On each device, install from the demo URL, launch from the icon and sign in. On iPhone, test email/password and Google in separate signed-out sessions. Opt in, lock the device, send a fake event from a separate admin session, and tap the notification. Verify the event title and retained login. Switch off in Account, send another announcement to the remaining test devices, and verify which devices actually receive it. Repeat with dark mode and high contrast enabled in Account. A provider acceptance and a notification observed on a device are separate checks.

## Front desk and future stores

The [5 × 7 inch counter card](front-desk-card.pdf), [PNG](member-app-qr.png), and [SVG](member-app-qr.svg) encode **https://fescuegolfclub.com/app**. Print at actual size for the club rollout. Use the demo deployment’s `/app` address for previews. Future store buttons can live at the same public route.

The [one-page native app plan](native-app-plan.pdf) covers iOS and Android distribution, the next-bay widget, and adding native delivery channels.
