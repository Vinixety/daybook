# Daybook

Daybook is a clean, minimal planner for school and life, with a gym log built in. It installs like a normal app on Android and Windows (no app store), works offline, and syncs through your own Google account.

The app has five tabs:

| Tab | What's on it |
|---|---|
| **Today** | Greeting, today's treat (something to look forward to), today's goals (with carry-over from yesterday), what's due soon, habit check-ins, today's calendar, upcoming tests, and progress on big goals |
| **Tasks** | To-dos, homework, tests and school events. Views: All open, Today, Next 7 days, Overdue, No date, Done. Filter by type, class or priority, sort and group, and search |
| **Calendar** | Month or agenda view of your Google Calendar, plus your dated tasks. Add, edit and delete events |
| **Goals** | Big goals with steps or a number target, progress bars, target dates and linked habits, plus habits with streaks and an 18-week history |
| **Gym** | The old Liftbook: workouts, routines, history, progress charts, records, plate calculator, 1RM and rest timer |

Settings sit behind the gear icon in the top right. They cover classes and teachers, daily reminders, reminder times, the calendar, the theme (light or dark), backups and install.

## Tasks

Each item has:

- title and type (to-do, homework, test or event)
- class and due date, with an optional time
- priority and estimated time
- reminders and links
- notes and a grade

**Tests go on Google Calendar automatically.** Other items go on it only if you turn on the Google Calendar switch for that item.

**Reminders** are delivered through Google Calendar, so they pop up on every device signed in to Google Calendar:

- On a calendar item, they become alerts on that event.
- Otherwise, Daybook puts a small "⏰" event on a separate **Daybook reminders** calendar.
- Reminders disappear when the item is marked done.

**Daily reminders** are repeating calendar events. "Study AP Biology" at 7 pm is set up already; you can change it in Settings.

## Treats

Something small to look forward to every day.

- **Plan the week on Sunday.** Today shows a reminder to plan on Sundays, and a "Plan this week's treats" notification arrives at 6 pm. The planner shows Monday to Sunday with one treat a day. **Same as last week** copies last week's plan, and **Surprise me** fills empty days from his ideas list.
- **Times fit his week.** Treats are after school (4:30 pm) on Tuesday and Thursday, after the gym on Monday and Friday (5:30 pm) and Wednesday (6 pm, after ASAs), and 3 pm at weekends. Gym days start as "Snack or reward drink", but he can pick anything.
- **On his calendar.** Each treat goes on his Google Calendar with a notification at its time. Today's treat also shows at the top of the Today tab and on the Today widget.
- **No streaks and no "missed" warnings, on purpose.** A treat that turns into a chore stops being something to look forward to.

Times, gym days, the gym-day treat and the ideas list are in **Settings → Treats**.

## Sync

When you're signed in, everything is saved in a hidden app-data folder in your Google Drive. Only Daybook can see that folder.

- Each device keeps a full copy, so the app works offline.
- Changes are merged item by item, so editing on the phone and laptop at the same time doesn't lose anything.

## Setup

1. Host the files on GitHub Pages:
   1. In the repository, go to **Settings → Pages**.
   2. Under **Build and deployment**, choose **Deploy from a branch**, then **`main`**, then **`/ (root)`**.
2. Do the one-time Google setup in **[SETUP.md](SETUP.md)** (about 10 minutes). Then put the Client ID in `config.js`.
3. Install the app:
   - **Pixel / Android:** install the Android app, which adds home-screen widgets. See **[ANDROID.md](ANDROID.md)**. It needs one more small Google step. Without widgets, open the site in Chrome and tap ⋮ → **Install app** instead.
   - **Windows:** open the site in Chrome or Edge, then click the install icon in the address bar.

### Moving over from Liftbook

- If Liftbook was opened from the same `vinixety.github.io` address, its workouts are imported automatically the first time Daybook opens.
- Otherwise, use **Backup** in Liftbook, then **Restore** in Daybook (Gym → Tools, or Settings → Your data).

## For developers

Daybook is plain HTML, CSS and JavaScript modules. There is no build step and nothing to install. The Android app in `android/` is a Kotlin wrapper around the website that adds the widgets; [ANDROID.md](ANDROID.md) explains how to build it.

To run it locally:

```
python3 -m http.server 8080
```

Then open <http://localhost:8080>. Google sign-in only works from an origin you've added to the OAuth client.

| Path | Contents |
|---|---|
| `index.html`, `config.js` | The app shell and the Google Client ID |
| `js/main.js` | Tabs, routing, header and startup |
| `js/store.js` | Planner data, saved locally and merged per record |
| `js/sync.js`, `js/google.js` | Drive app-data sync and Google sign-in |
| `js/gcal.js`, `js/calendar.js` | The Google Calendar API, reminders and the Calendar tab |
| `js/today.js` | The Today tab |
| `js/tasks.js` | The Tasks tab |
| `js/goals.js` | The Goals tab |
| `js/classes.js` | Classes and teachers |
| `js/settings.js` | Settings |
| `js/gym.js`, `js/gym-data.js` | The gym log (from Liftbook) and its exercise library |
| `css/app.css`, `css/gym.css` | Styles |
| `sw.js` | Offline cache. Bump `VERSION` when you deploy changes |
| `js/native.js` | The bridge to the Android app (only used inside it) |
| `android/`, `download/Daybook.apk` | The Android app and its signed build |
