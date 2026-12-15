# Setting up Google sign-in for Daybook

Daybook uses Google for two things:

- **Sync:** it keeps everything in sync between the phone, laptop and PC. The data sits in a hidden app folder in his Google Drive, which only Daybook can see.
- **Google Calendar:** it shows his calendar, adds tests to it, and sends reminders through it.

Google needs to know the app exists before it lets anyone sign in. You do this once, in Google Cloud. It's free and takes about 10 minutes, and it needs no credit card.

> **Who should do this:** a parent, with your own Google account. Google Cloud is for adults. He only signs in to the finished app.

The steps below assume the app lives at `https://vinixety.github.io/daybook/`. If it lives at a different address, use that one instead. Daybook's **Settings → Account** screen shows the exact two addresses to copy.

---

## 1. Create a project

1. Go to <https://console.cloud.google.com/> and sign in with your Google account. Accept the terms if Google asks.
2. Open the project picker at the top of the page. Choose **New project**, name it `Daybook`, and click **Create**.
3. Make sure **Daybook** is the project selected at the top.

## 2. Turn on the two APIs

1. Open the menu (☰) and go to **APIs & Services → Library**.
2. Search for **Google Calendar API**, open it, and click **Enable**.
3. Go back to the Library. Search for **Google Drive API**, open it, and click **Enable**.

## 3. Describe the app (the consent screen)

1. Open the menu (☰) and go to **Google Auth Platform**. In some versions of the console this is under **APIs & Services → OAuth consent screen**. Click **Get started**.
2. Fill in the app information:
   - **App name:** `Daybook`
   - **User support email:** your email
3. For **Audience**, choose **External**.
4. For **Contact information**, enter your email.
5. Agree to the policy and click **Create**.
6. Go to **Audience**, find **Test users**, click **Add users**, enter **his Gmail address** and save. Add yours too if you want to try the app.

## 4. Create the Client ID

1. In Google Auth Platform, go to **Clients**. In older versions this is **APIs & Services → Credentials → Create credentials → OAuth client ID**.
2. Click **Create client** and fill it in:
   - **Application type:** Web application
   - **Name:** `Daybook web`
   - **Authorized JavaScript origins:** add `https://vinixety.github.io`
     - No slash at the end.
   - **Authorized redirect URIs:** add `https://vinixety.github.io/daybook/`
     - Keep the slash at the end.
     - Match it exactly, letter for letter. Settings → Account in the app shows the value to copy.
3. Click **Create**. Google shows a **Client ID** that looks like `1234567890-abc…xyz.apps.googleusercontent.com`. Copy it.
   - The Client ID isn't a secret; it only names the app.
   - Google may also show a "client secret". Daybook doesn't use it, so leave it alone.

## 5. Give Daybook the Client ID

Choose one of these:

- **Put it in the code (best):** this sets it once for every device.
  1. On GitHub, open `config.js` in the repository and click the pencil icon.
  2. Paste the ID between the quotes: `clientId: '1234…apps.googleusercontent.com',`
  3. Commit. The site updates within a minute or two.
- **Or paste it in the app:** open Daybook, go to **Settings → Account**, paste the ID and press **Save**. You have to do this once on each device.

## 6. Connect

On each device, open Daybook and tap **Connect Google** (on Today, or in Settings). Sign in with **his** account, then tick **every** box on the permissions screen. If a box is left unticked, Daybook tells you which one it still needs.

### "Google hasn't verified this app"

This warning is normal, because the app is your own and hasn't gone through Google's review. Click **Continue**. If you don't see Continue, click **Advanced → Go to Daybook**.

---

## Optional: stop the weekly sign-in

While the app is in **Testing**, Google may ask him to sign in again about once a week. To stop that:

1. Go to **Google Auth Platform → Audience** and click **Publish app**.
2. Confirm. Google may say verification is needed. You can ignore that, because unverified apps still work for up to 100 people.

After publishing, the "unverified app" screen still appears once on each device. Click through it the same way as above.

## Reminders on his phone

Reminders are Google Calendar notifications, so they arrive through the **Google Calendar** app on his Pixel. To make sure they show up:

1. Install the Google Calendar app and sign in with his account.
2. After Daybook has synced once, open the Calendar app's menu (☰). Make sure **Daybook reminders** is ticked: it holds the reminders for homework and to-dos that aren't on the calendar themselves.
3. Allow notifications for the Calendar app in Android settings.

## If something goes wrong

| What you see | What to do |
|---|---|
| `redirect_uri_mismatch` | Check the redirect URI from step 4. It has to match **exactly** what Settings → Account shows, including the slash at the end. |
| `access_denied`, or "has not completed the Google verification process" | His Gmail isn't on the **Test users** list from step 3, or the app isn't published. |
| "Access blocked" on a supervised account | If his account is managed with Family Link, approve third-party app access for Daybook in Family Link. |
| A box was left unticked | In Settings, tap **Disconnect**, then **Connect** again and tick every box. |
| Calendar events don't appear | In Settings, tap **Sync now**. Then, on the Calendar tab, tap the filter button (top right) and check which calendars are shown. |
