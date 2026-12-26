# App Store Connect answers (TestFlight, family only)

Paste-ready text for the native iOS (SwiftUI) app, which talks to the same lobby server as the website. Items marked **Will** need an answer only he can give; they are collected at the end.

Privacy policy URL: `https://aranda-guess-who.vercel.app/privacy.html` (source: `public/privacy.html`).

## App record

| Field | Value |
|---|---|
| Platform | iOS |
| Primary language | English (U.S.) |
| Name | one of the options below (**Will** picks) |
| Subtitle | `Family faces, one mystery card` |
| Primary category | Games; subcategories Board and Family |
| Price | Free |
| Kids Category | No (do not opt in) |
| Content rights | "Does your app contain, show, or access third-party content?" Yes, and you have the rights: the family portraits (**Will** confirms with the artist) |
| License agreement | Apple's standard EULA |

### Name options

Apple bars another company's product name in an app name, and "Guess Who?" is a live Hasbro mark, so none of these use it. "Who Is It?" is avoided too: it is the same board game's name in some countries. Names are limited to 30 characters and must be unused on the App Store, so have a second choice ready.

1. `Aranda Faces` (recommended: short, and reads well under an icon)
2. `Aranda Mystery Match`
3. `Flip & Find: Aranda`
4. `Aranda Family Face-Off`
5. `Mystery Aranda`

Under the icon iOS shows about 12 characters; set the home screen name (`CFBundleDisplayName`) to `Aranda` or `Aranda Faces`.

Keep "Guess Who" out of the iOS app's name, icon and in-app title as well. The website still says "Aranda Guess Who"; that only matters if the app shows or links to it prominently.

## TestFlight > Test Information

**Beta App Description**

```
A two-player guessing game made for the Aranda family. Each player gets a secret family member card. Take turns asking yes-or-no questions, flip down the faces that don't match, and be the first to name the other player's card.

Pick one of four generations of the family to play with, add the two wild cards if you like, and play a relative anywhere by sharing a four-letter lobby code. It plays against the website too, so the other player does not need the app.
```

**Feedback Email**: **Will**

**Marketing URL** (optional): `https://aranda-guess-who.vercel.app`

**Privacy Policy URL**: `https://aranda-guess-who.vercel.app/privacy.html`

**What to Test** (per build)

```
Thanks for trying the family game! Please play at least one full game against someone else and tell me what felt off.

1. Start a lobby, share the code or link, and have a relative join from their phone.
2. Play a full game: ask a question (typed or out loud), answer, flip tiles, make a final guess, then tap rematch.
3. In the middle of a game, switch to another app or lock the phone for a minute, then come back. You should be back in your seat.
4. Try it with sound on, and again after a phone call or with the silent switch on.
5. Try each generation and the wild cards.

Tell me about: anything cut off by the notch or the keyboard, animations that stutter, sounds that go missing, and any time you got kicked out of a game. Use "Send Beta Feedback" in the TestFlight app, or take a screenshot and share it from there.
```

**Beta App Review Information** (needed once, for the first build sent to external testers)

| Field | Value |
|---|---|
| Contact first name, last name, phone, email | **Will** |
| Sign-in required | No |

Review notes:

```
This is a private family card game with no accounts and no sign-in.

It is a two-player game, and the second player can be a web browser. Create a lobby in the app, then open https://aranda-guess-who.vercel.app in any browser and enter the four-letter lobby code shown in the app (or open the lobby link). The browser is the second player. Then start the game from the app.

The portraits are illustrations of members of the developer's own family, used with their permission. The app has no ads, purchases, analytics or tracking.
```

Family members added as external testers (by email, or a public link) are the practical route: internal testers must be users on the App Store Connect team.

## App Privacy (privacy label)

What the lobby server does (checked in `party/server.ts` and `party/game.ts`; the web client in `src/net.ts`, `src/App.tsx` and `src/sound.ts` sends the same things): no accounts, no analytics, no third-party requests. These answers assume the iOS app sends the server only what the web client does and adds no analytics, ads or crash-reporting SDK. The server stores, per lobby, the display name, a random player id, and the game state including typed questions. It deletes the record when both players leave, or 24 hours after the last activity.

Apple counts data as collected when it is kept longer than needed to serve the request in real time. The 24-hour idle window can be read as longer than that, so the recommended answers declare it. This costs nothing and cannot be wrong.

**Recommended answers**

- Do you or your third-party partners collect data from this app? **Yes**
- Data types:
  - **User Content > Gameplay Content** (moves and typed questions)
  - **Identifiers > User ID** (display name and the random player id)
- For each type:
  - Used for: **App Functionality** only
  - Linked to the user's identity: **No**
  - Used for tracking: **No**
- Everything else (Contact Info, Location, Contacts, Usage Data, Diagnostics, and so on): not collected.

**Alternative**: "No, we do not collect data from this app" ("Data Not Collected"), on the reading that a lobby record exists only to run the live game. Defensible, but it is an interpretation Apple has not confirmed; use the answers above.

If crash reporting or analytics is ever added to the app, these answers and `public/privacy.html` must be updated first.

## Age rating

Expected result: **4+**. Answer the questionnaire as follows.

| Question | Answer |
|---|---|
| Parental Controls | No |
| Age Assurance | No |
| Unrestricted Web Access | No |
| User-Generated Content | No (nothing is broadly distributed) |
| Social Media | No |
| Messaging and Chat | **Yes**: a player can type a question (200 characters) that the one opponent sees. Still rates 4+. |
| Shared Location | No |
| Advertising | No |
| Profanity or Crude Humor | None |
| Horror/Fear Themes | None |
| Alcohol, Tobacco, or Drug Use or References | None |
| Dating and Relationships | No |
| Medical or Treatment Information | None |
| Health or Wellness Topics | No |
| Mature or Suggestive Themes | None |
| Sexual Content or Nudity | None |
| Graphic Sexual Content and Nudity | None |
| Cartoon or Fantasy Violence | None |
| Realistic Violence | None |
| Prolonged Graphic or Sadistic Realistic Violence | None |
| Guns or Other Weapons | None |
| Gambling | No |
| Simulated Gambling | None |
| Contests | None |
| Loot Boxes | No |
| Made for Kids / Kids Category | No |

## Export compliance

The app's only encryption is HTTPS and secure WebSockets provided by iOS. It should contain no encryption code of its own (true as long as the app uses `URLSession` for the socket and adds no crypto library).

- "What type of encryption algorithms does your app implement?" **None of the algorithms mentioned above.**
- Result: no export compliance documentation required.
- To stop App Store Connect asking on every build, the iOS project's `Info.plist` should set `ITSAppUsesNonExemptEncryption` to `NO` ("App Uses Non-Exempt Encryption").

## Only Will can answer

1. **App name**: pick from the options above, with a backup in case it is taken.
2. **Feedback email** for testers, and the **review contact** name, phone and email.
3. **Seller name**: an individual Apple Developer account shows your legal name to testers.
4. **Portrait rights**: confirm the relative who drew the cards, and the family members shown (parents for the children), are fine with the app. Needed to answer "content rights" truthfully.
5. **Privacy page contact**: the page says to ask Will Hunter in person. Say if you would rather it show an email address.
6. **Tester list**: the family email addresses to invite.
