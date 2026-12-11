# Player Feedback Setup (Google Forms + Google Sheets)

Capital Boss sends anonymous player feedback (**1–5 fun rating**, **optional feature idea / bug message**, and **anonymous gameplay context** like app version, OS, language, business count, tap level, and rank) directly to a **Google Form** linked to **Google Sheets** — 100% free, unlimited, zero server maintenance, and zero private credentials in the APK.

## 1. Create the Google Form (2 minutes)

1. Go to [forms.new](https://forms.new) and create a form titled **`Capital Boss — Player Feedback`**.
2. Add **3 Short Answer / Paragraph questions** (make sure **none** of them require Google sign-in and disable *"Collect email addresses"* in Settings):
   1. **Fun Rating (1-5)** — Short answer *(or Linear scale 1–5)*
   2. **Feedback (Ideas / Bugs)** — Paragraph
   3. **Game Context (Auto)** — Short answer
3. In the **Responses** tab, click **Link to Sheets** → create a new spreadsheet. Every player submission will appear there automatically with timestamp, rating, text, and gameplay context (and Google Forms also shows automatic rating charts!).

## 2. Get the Form URL and `entry.XXXX` IDs (30 seconds)

1. In the top-right menu (`⋮`) of your Google Form, click **Get pre-filled link** (*Obtener enlace prellenado*).
2. Fill the 3 fields with recognizable dummy values:
   - Fun Rating: `5`
   - Feedback: `TESTMSG`
   - Game Context: `TESTMETA`
3. Click **Get link** → **Copy link**. It will look like:
   ```text
   https://docs.google.com/forms/d/e/1FAIpQLSeXXXXXXX/viewform?usp=pp_url&entry.111111111=5&entry.222222222=TESTMSG&entry.333333333=TESTMETA
   ```
4. Extract the 4 values:
   - `EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL` = everything up to `/viewform`, replacing `/viewform` with `/formResponse`:
     `https://docs.google.com/forms/d/e/1FAIpQLSeXXXXXXX/formResponse`
   - `EXPO_PUBLIC_FEEDBACK_ENTRY_RATING` = `entry.111111111`
   - `EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE` = `entry.222222222`
   - `EXPO_PUBLIC_FEEDBACK_ENTRY_META` = `entry.333333333`

## 3. Configure Locally and on EAS Build

Add the 4 variables to your local `.env` (for Expo Go testing):

```bash
EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL=https://docs.google.com/forms/d/e/1FAIpQLSeXXXXXXX/formResponse
EXPO_PUBLIC_FEEDBACK_ENTRY_RATING=entry.111111111
EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE=entry.222222222
EXPO_PUBLIC_FEEDBACK_ENTRY_META=entry.333333333
```

And add them to EAS so preview & production AAB builds include them:

```bash
eas env:create --environment production --name EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL --value "https://docs.google.com/forms/d/e/.../formResponse" --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_FEEDBACK_ENTRY_RATING --value "entry.111111111" --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE --value "entry.222222222" --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_FEEDBACK_ENTRY_META --value "entry.333333333" --visibility plaintext
```

## 4. When Does the Pop-up Appear?

- **Automatic smart trigger:** Appears once the player has completed the tutorial, opened **at least 1 business**, and played **5 minutes** of active foreground gameplay — and only during a calm moment (never over offline earnings, crises, or ads).
- **Respects player choice:**
  - Submitting feedback marks it complete so it **never prompts again**.
  - Tapping **Later** snoozes the prompt for **48 hours**.
  - Tapping **Don't ask again** permanently suppresses automatic prompts.
- **Manual access anytime:** Players can always open the same modal from **Profile → Send Feedback**.
