# T3-Sidebar

A searchable sidebar for Paseo, with project filters and Working, Snoozed, and Settled chats. This fork adds scheduled chat reminders and a touch layout for Paseo's iOS and Android clients. It is not an extension for T3 Code.

## Install 1.2.2

Requires Paseo 0.18.1 or later. Install on a Paseo daemon your desktop and phone connect to:

```sh
paseo plugin install git:XDwanj/paseo-T3-Sidebar --ref v1.2.2
```

In each client, open **Settings → Sidebar → Sidebar view → T3-Sidebar**. On a phone, open the normal Paseo sidebar. No separate mobile app or sideloading is required. If you already installed upstream T3-Sidebar on that daemon, the source has the same plugin ID: switch its source rather than installing two copies with the same ID. Your existing Settled flags are stored on the owning hosts and are not removed when switching sources.

Settled is collapsed on first use. Each device remembers its last manually expanded/collapsed state across sidebar and app reopen.

## Use reminders

Right-click a chat on desktop or long-press it on mobile, then choose **Snooze thread**. Choose a preset or enter a local date and time as `YYYY-MM-DD HH:mm`. It moves to **Snoozed** without marking the chat Settled. Use **Wake now** or **Reschedule reminder** to change it early. At the deadline it returns under **Working** with **Reminder due** until dismissed or settled. A reminder does not pause or resume the underlying agent.

The deadline and settled flag are stored in the chat's metadata on its owning Paseo host. Devices connected to the same host see the same deadline, including after a restart. An overdue reminder surfaces when the sidebar is next open; this version does not send OS-level push notifications when the app is closed.

## Development

With Node.js 22.18 or later:

```sh
npm ci
npm test
npm run typecheck
```

This fork retains the original project and asset licenses. Refer to LICENSE.paseo and LICENSE.upstream.
