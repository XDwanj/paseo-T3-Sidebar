# T3-Sidebar

A searchable sidebar for Paseo, with project filters and Pinned, Working, Snoozed, and Settled chats. This fork adds scheduled chat reminders and a touch layout for Paseo's iOS and Android clients. It is not an extension for T3 Code.

## Install 1.3.0

Requires Paseo 0.18.1 or later. Install on a Paseo daemon your desktop and phone connect to:

```sh
paseo plugin install git:XDwanj/paseo-T3-Sidebar --ref v1.3.0
```

In each client, open **Settings → Sidebar → Sidebar view → T3-Sidebar**. On a phone, open the normal Paseo sidebar. No separate mobile app or sideloading is required. If you already installed upstream T3-Sidebar on that daemon, the source has the same plugin ID: switch its source rather than installing two copies with the same ID. Your existing Settled flags are stored on the owning hosts and are not removed when switching sources.

Settled is collapsed on first use. Each device remembers its last manually expanded/collapsed state across sidebar and app reopen.

## Organize chats

- **Pinned**: pin an individual thread from its menu; workspace pinning remains independent. Drag rows in the unfiltered desktop list to reorder, drag to Pinned/Active/Settled to move sections, or use Move up/down in the thread menu on mobile. Ordering is saved in thread metadata.
- **Groups**: create or join a named group from any chat menu, including chats on different connected Paseo hosts or projects. Group headings can be collapsed, renamed or ungrouped. Grouped running chats stay in their group. Collapse preference remains on each device. Group edits across hosts can partially fail if a host is unavailable; reconnect it and retry.
- **Working**: running and background-work threads live below Active unless pinned/grouped; a completed or failed ungrouped thread returns to the front of Active.
- **Settled**: a new turn/message reopens a settled thread. By default, the host settles eligible idle threads after 7 days, excluding pinned, snoozed, running/background and attention-required threads. This only changes plugin metadata, not the workspace or conversation history.

Open **Settings → Plugins → T3-Sidebar → Thread lifecycle** for host-specific idle days (0 disables auto-settle) and snooze-duration presets.

## Use reminders

Right-click a chat on desktop or long-press it on mobile, then choose **Snooze thread**. Choose a configurable duration preset, Tomorrow at 9:00, Indefinitely, or enter a local date and time as `YYYY-MM-DD HH:mm`. It moves to **Snoozed** without marking the chat Settled. Use **Wake now** or **Reschedule reminder** to change it early. At the deadline it returns under **Working** with **Reminder due** until dismissed or settled. A new turn, error, or permission/input request exposed by Paseo can wake it earlier. A reminder does not pause or resume the underlying agent.

The deadline and settled flag are stored in the chat's metadata on its owning Paseo host. Devices connected to the same host see the same deadline, including after a restart. An overdue reminder surfaces when the sidebar is next open; this version does not send OS-level push notifications when the app is closed. Host-side hooks run while the sidebar is closed. With Paseo 0.18.1 the periodic sweep starts on the first supported agent event or a client opening the sidebar or lifecycle settings on that host after plugin/daemon startup. Providers that do not expose an input request to Paseo cannot trigger an early wake. PR-specific watches and T3 native scheduled tasks are not implemented.

## Development

With Node.js 22.18 or later:

```sh
npm ci
npm test
npm run typecheck
```

This fork retains the original project and asset licenses. Refer to LICENSE.paseo and LICENSE.upstream.
