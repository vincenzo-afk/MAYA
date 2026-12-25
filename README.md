# MAYA

> A private AI companion web app for chat, voice notes, calls, memories and games.

[![CI](https://github.com/vincenzo-afk/MAYA/actions/workflows/ci.yml/badge.svg)](https://github.com/vincenzo-afk/MAYA/actions/workflows/ci.yml)
[![React](https://img.shields.io/badge/React-19.3-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/license-MIT-6f42c1.svg)](./package.json)

[Live demo: not configured](#deployment) · [Getting started](#getting-started) · [Report a bug](https://github.com/vincenzo-afk/MAYA/issues) · [Request a feature](https://github.com/vincenzo-afk/MAYA/issues/new)

---

## <a name="table-of-contents"></a>Table of Contents

- [About the Project](#about-the-project)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Usage](#usage)
- [API Reference](#api-reference)
- [Project Structure](#project-structure)
- [Features and Roadmap](#features-and-roadmap)
- [Testing](#testing)
- [Deployment](#deployment)
- [Contributing](#contributing)
- [Security](#security)
- [License](#license)
- [Acknowledgments](#acknowledgments)
- [Support](#support)

---

## <a name="about-the-project"></a>About the Project

MAYA is a full-stack companion web application designed for private, ongoing conversations. A signed-in user can chat with Maya in English or Hinglish, receive streamed replies, record voice notes for server-side transcription, use browser voice-call mode, play activities, co-watch a YouTube video, and preserve relevant personal context over time. The application presents Maya as an artificial-intelligence companion rather than a human, a conscious being, or a substitute for professional care. [1] [2]

The experience is user-scoped. Messages, memories, mood entries, daily check-ins, preferences, relationship context, game sessions, and YouTube co-watch sessions are persisted against the authenticated user record. [3] [4]

### Key capabilities

| Area            | Capability                                                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Conversation    | Streamed text responses over Server-Sent Events (SSE), emotion labeling, English/Hinglish-friendly prompting, and persisted history.      |
| Continuity      | Durable memory candidates for personal facts, relationship context, recurring mood, and meaningful topics.                                |
| Voice           | Voice-note recording and server-side transcription, browser speech synthesis, and browser speech-recognition call mode where supported.   |
| Expression      | Emoji reactions, animated GIFs, and stickers from both sides: Maya sends them when they fit the moment, and always when asked.             |
| Activities      | 29 in all. Against Maya: chess, checkers, Ludo, Snakes & Ladders, Connect Four, five in a row, Reversi, Mancala, crazy eights, Battleship, dots and boxes, memory, Pig, XO, and rock paper scissors. Alone: Sudoku, 2048, Minesweeper, Snake, sliding tiles, lights out, repeat the pattern, guess the word, riddles, math, weekdays, and tongue twisters. Together: Would You Rather and co-watching. |
| Co-watching     | YouTube videos and video files from the device. Maya follows with still frames, short sound clips, and chat about the current moment. |
| Personalisation | Name, picture, personality, language, colours, text size, layout, voice, and game level, all changeable in Settings.                          |
| Your own AI     | Any OpenAI-compatible model, from a hosted service or running on the user's computer, instead of the built-in one.                          |
| Knowledge map   | People, places, and things from past chats and how they connect, used in replies and editable by the user.                                 |
| Account privacy | Passwordless Supabase email verification, a first-party signed session cookie, and user-scoped server procedures.                         |

> **Companion boundary:** Maya’s prompt discloses that she is AI when asked, avoids claims of physical life or consciousness, and directs crisis content toward local emergency support and trusted people. [2]

### Architecture overview

The React client communicates with the Express server through the tRPC transport at `/api/trpc`. Text chat uses the authenticated `POST /api/maya/stream` endpoint, which sends incremental SSE events and persists the completed response. Email verification is handled by Supabase, while the server maintains a first-party signed session cookie. Runtime persistence and private media storage use Supabase; Groq supplies the built-in chat model and voice-note transcription; a user can connect a different chat model. [1] [4] [5]

```mermaid
flowchart LR
  U[Signed-in user] --> C[React client]
  C -->|tRPC + credentials| T["/api/trpc"]
  C -->|POST + SSE| S["/api/maya/stream"]
  C -->|Email-link completion| A["/api/auth/complete-email-verification"]
  C -->|MediaRecorder| V[Voice-note procedure]

  T --> E[Express + tRPC]
  S --> E
  A --> E
  V --> E
  E -->|Email verification| SA[Supabase Auth]
  E -->|Persistence| SP[(Supabase PostgreSQL)]
  E -->|Private media| SS[Supabase Storage]
  E -->|Chat completion| G[Groq]
  E -->|Audio transcription| W[Groq Whisper]
```

### Conversation lifecycle

1. The client submits a message to the authenticated stream endpoint.
2. The server authenticates the signed session, stores the user message, and assembles context from recent messages, memories, and relationship state.
3. Groq response deltas are relayed to the browser as SSE `delta` events.
4. The server stores Maya’s completed reply, records emotion and mood context, updates relationship state, and saves eligible memory candidates. [2] [4]

---

## <a name="tech-stack"></a>Tech Stack

| Layer                | Technologies verified in the repository                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend             | React **19.3** and React DOM **19.3**, TypeScript **5.9.3**, Vite **7.3**, Wouter **3.7.1**, TanStack React Query **5.108**, Tailwind CSS **4.3**, Framer Motion **12.43**. |
| Backend              | Node.js, Express **4.22**, tRPC **11.37**, Zod **4.6**, SuperJSON **1.13**, and TSX **4.23**.                                                                               |
| Database and storage | Supabase PostgreSQL and Supabase Storage at runtime; Drizzle ORM **0.45** and Drizzle Kit **0.31** for the tracked schema and migration history.                                  |
| AI and media         | Groq chat completion and Groq Whisper-compatible transcription through server-side adapters; browser `SpeechSynthesis` and `SpeechRecognition` for supported voice features.          |
| Activities           | Chess.js **1.4.0** for chess rules; the remaining activities are implemented in the client and server activity utilities.                                                             |
| Quality              | Vitest **4.1**, the TypeScript compiler, Prettier **3.10**, and GitHub Actions continuous integration.                                                                             |
| Deployment           | Render Node web service defined in [`render.yaml`](./render.yaml).                                                                                                                    |

The package manager is pinned to `pnpm@10.4.1`. [6]

---

## <a name="getting-started"></a>Getting Started

### Prerequisites

You need a current Node.js release compatible with the project’s TypeScript and Vite toolchain, plus `pnpm@10.4.1`. The repository does not declare a Node.js `engines` range. Runtime use requires a Supabase project and a Groq API key. Database migration commands additionally require a PostgreSQL connection string. [6] [7]

### Installation

```bash
git clone https://github.com/vincenzo-afk/MAYA.git
cd MAYA
pnpm install --frozen-lockfile
```

### Configuration

Create environment variables in the local development environment or your deployment provider. Do not commit real credentials.

| Variable                         | Purpose                                                                                                    | Required                         |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `SUPABASE_URL`                   | Server-side Supabase project URL for Auth, database access, and storage.                                   | Runtime                          |
| `SUPABASE_SECRET_KEY`            | Server-only Supabase secret key. Never expose it to the browser.                                           | Runtime                          |
| `VITE_SUPABASE_URL`              | Browser-visible Supabase project URL used while completing an email-link session.                          | Client auth                      |
| `VITE_SUPABASE_PUBLISHABLE_KEY`  | Browser-visible Supabase publishable key used by the email-link completion flow.                           | Client auth                      |
| `GROQ_API_KEY`                   | Server-only credential for Maya responses and voice-note transcription.                                    | Runtime AI features              |
| `JWT_SECRET`                     | Signs the session cookie and encrypts saved API keys. Changing it signs everyone out and users must enter their AI keys again. | Runtime                          |
| `OWNER_OPEN_ID`                  | Supabase user identifier eligible for the owner/admin role during user upsert.                             | Runtime authorization            |
| `DATABASE_URL`                   | PostgreSQL connection string consumed by Drizzle commands.                                                 | `pnpm db:push`                   |
| `PORT`                           | Preferred HTTP port; the server searches from this value through the next 19 ports.                        | Optional; defaults to `3000`     |
| `NODE_ENV`                       | Selects Vite middleware in development and static serving in production.                                   | Optional; package scripts set it |
| `RUN_EXTERNAL_CREDENTIAL_CHECK`  | Set to `1` to enable the live Groq and Supabase credential test.                                           | Optional test flag               |
| `RUN_EXTERNAL_CREDENTIAL_CHECKS` | Set to `true` to enable the live browser-facing Supabase configuration test.                               | Optional test flag               |
| `VITE_ANALYTICS_ENDPOINT`        | Optional Umami analytics server endpoint inserted into the client HTML.                                    | Optional analytics value         |
| `VITE_ANALYTICS_WEBSITE_ID`      | Optional Umami website identifier inserted into the client HTML.                                           | Optional analytics value         |
| `BUILT_IN_FORGE_API_URL`         | Loaded by the shared environment compatibility map; it is not required by the active Maya email-auth flow. | Optional compatibility value     |
| `BUILT_IN_FORGE_API_KEY`         | Loaded by the shared environment compatibility map; keep it server-side if configured.                     | Optional compatibility value     |

The `VITE_` variables are included in the browser bundle and must therefore contain only publishable values. [1] [5] [7] [8]

### Run everything locally

Local mode needs only a Groq key. Create a `.env` file, which Git ignores:

```bash
GROQ_API_KEY=your-groq-key
JWT_SECRET=any-long-random-string
MAYA_STORAGE=local
```

Accounts, chats, memories, and voice notes are stored in `.maya-data/` (change it with `MAYA_DATA_DIR`). Message text and voice notes are still sent to Groq to produce replies and transcripts. Entering an email address signs in immediately, without verification, so the server accepts connections from this computer only. Do not use local mode for a hosted deployment.

### Database migrations

The repository tracks PostgreSQL schema and Drizzle migrations. With a valid `DATABASE_URL`, run:

```bash
pnpm db:push
```

#### Update a hosted database

Render does not run migrations. After deploying a version that adds a file to `drizzle/`, open the SQL editor in the Supabase dashboard, paste the contents of [`drizzle/0001_settings_and_knowledge.sql`](./drizzle/0001_settings_and_knowledge.sql), and run it once. It adds the tables for settings, AI connections, and the knowledge map, changes no existing data, and is safe to run again. Until then chat and games keep working, and Settings says that an update is needed. Local mode updates its own database when it starts.

Before using voice notes, create a **private** Supabase Storage bucket named `maya-media`; migrations do not create it.

The runtime data-access layer uses Supabase’s server client and the tables defined in [`drizzle/schema.ts`](./drizzle/schema.ts). [3] [7]

### Run the development server

```bash
pnpm dev
```

The development script runs `tsx watch server/_core/index.ts`. The server prefers port `3000` and selects an available port within the next 20-port range when necessary. [1] [6]

---

## <a name="usage"></a>Usage

### Sign in and start a conversation

1. Run `pnpm dev` and open the local URL printed by the server.
2. Enter an email address in the Maya sign-in screen.
3. Open the passwordless verification link sent by Supabase.
4. Send a message. Maya streams the reply and stores the completed conversation in the signed-in account.

### Voice features

| Feature    | User flow                                                                                                    | Requirements and limits                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Voice note | Record audio, upload it, transcribe it on the server, and receive Maya’s reply.                              | Microphone permission, Supabase Storage, Groq transcription, and a payload below 16 MB.           |
| Voice call | Start the browser call interface; speech recognition captures input and speech synthesis reads Maya’s reply. | Browser support for `SpeechRecognition` or `webkitSpeechRecognition`, plus microphone permission. |
| Tongue twisters | Use the activity prompt and speak when the game requests input.                                              | Browser speech-recognition support.                                                               |

Speech recognition is not available in every browser. The client displays a fallback when the capability is missing. [9]

### GIFs and stickers

Open the smiley beside the message box to send a GIF or sticker; Maya replies to it. She can also send one herself, or react to your message. She only chooses from the set in `shared/mayaMedia.ts`, whose files are served from `client/public/gifs`, so no outside GIF service or extra API key is involved. She does not send pictures when a message sounds distressed.

She reacts when a message calls for it, such as good news, a joke, or a loss. **Settings → Personality** sets how often she reacts and sends pictures, or turns either off.

### Settings

The Settings button (**More options** on a phone) has seven sections:

| Section         | What it changes                                                                                                             |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Look            | Light, dark, or dark at night by the clock, ready-made looks, theme and message colours, font, text size, message and picture shape, background or your own photo and its strength, width, spacing, line spacing, grey or black dark mode, side menu on the left or right, and movement. |
| Personality     | Up to eight saved personalities to switch between, name, pronouns, picture, role, humour, honesty, manners, questions, topics you like and topics to avoid, what she knows about you, reply length, language, the Hindi word for “you”, and emojis. |
| Chat and voice  | Voice, speaker, speed, pitch, call language, hands-free calls, reading aloud, the Enter key, times and clock, reply sound and volume, replies word by word or all at once, hiding the chat when you look away, quick replies, your own reactions, greeting, chat starters, and the side menu. |
| Games           | How well and how fast she plays, who starts, board and disc colours, move hints, end sound, celebrations, and which games are listed. |
| AI model        | Which AI writes the replies.                                                                                               |
| Memory and data | Learning, how much of the recent chat she reads again, the knowledge map, memories, a download of your data, saving, loading or resetting settings, clearing the chat, and forgetting everything. |
| Account         | Signing out, plus the journal and check-in on phones.                                                                      |

### Use your own AI model

Open **Settings → AI model**, choose where the model runs, press **Find models**, then **Test it** and **Save and use**.

- **Another AI service** works with OpenAI, Anthropic, Google Gemini, OpenRouter, Groq with your own key, and their equivalents. The key is encrypted on the server and never sent back to the browser. A hosted server only connects to public HTTPS addresses.
- **On my own computer** works with Ollama, LM Studio, and similar apps. When Maya runs in local mode, nothing else is needed. On a hosted site the browser talks to the model directly, so it works only on the computer running the model, and the app must allow the site:
  - Ollama: set `OLLAMA_ORIGINS=https://your-maya-address` and restart Ollama.
  - LM Studio: turn on CORS in its server settings.

- **Custom endpoint** is for any other API that accepts OpenAI-style chat messages:
  - **Endpoint URL**: the full address messages are posted to, for example `https://api.example.com/v1/chat/completions`. Query options such as `?api-version=1` are kept. A bare host, or an address ending in a version such as `/v1`, gets the usual path added.
  - **API key**: sent as `Authorization: Bearer`, or in a header you name, such as `x-api-key`.
  - **Extra headers**: one `Name: value` per line, encrypted like the key.
  - **Extra request fields**: JSON added to every request, such as `{"top_p": 0.9}`.
  - **Longest reply** and **Show replies as they are written**: turn the second off if the endpoint cannot stream.
  - On a hosted site, an address on your own network is called by the browser, without a key or extra headers.

If your model fails, Maya says so. She only falls back to the built-in AI when **Use the built-in AI if mine fails** is on, because that sends the message to Groq. Voice notes are always transcribed by Groq, and so is video sound; video pictures go to your model only if you mark it as able to see images.

### Knowledge map

After each reply, Maya picks out lasting facts, such as "You · sister · Priya" and "Priya · works at · Apollo Hospital", and uses the relevant ones in later replies. New facts replace ones they contradict. Open the map from the sidebar or **Settings → Memory and data** to see it as a picture or a list and to remove anything. She does not learn from messages that sound distressed, and learning can be turned off. The AI that writes the replies also does the learning; the built-in AI uses Groq.

### Add to a home screen

On a hosted HTTPS address, use the browser's **Add to Home Screen** or **Install** option to open Maya in her own window. She still needs an internet connection.

### Activities and co-watching

Open the activities drawer to choose a game, or co-watching. Every move Maya makes comes from code in the app, not from an AI model, so games are instant and work whichever model is connected. **Relaxed** lets you win more often, **Even** is a fair match, and **Sharp** plays to win. She celebrates each finished game, whether you or she won. Progress in most games is saved through the authenticated `maya.saveGameSession` procedure; the newer table games keep their place only while the games window is open. For co-watching, paste a YouTube link or choose a video file. Maya can see and hear a file directly. YouTube does not let other sites read its player, so **Let Maya watch** asks the browser to share the tab; this needs a desktop browser. Without it, Maya only knows the title and position. Frames and sound clips go to Groq through `maya.watchVideo` and are not stored; questions and answers join the normal chat. Groq limits image requests far more tightly than sound, so Maya listens continuously, looks when asked, and otherwise glances every few minutes. When the image limit is reached she answers from what she heard. [10] [11]

---

## <a name="api-reference"></a>API Reference

The application exposes an Express HTTP surface and a tRPC API. Protected procedures require the first-party session cookie created after Supabase email verification. The repository does not expose an unauthenticated public REST API for companion data. [1] [4] [5]

### Express routes

| Method | Path                                    | Authentication               | Description                                                                                                                              |
| ------ | --------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `/api/auth/request-email-verification`  | Public                       | Accepts `{ "email": "person@example.com" }`, validates and normalizes the address, and requests a Supabase email link.                   |
| `POST` | `/api/auth/complete-email-verification` | Access token in request body | Accepts `{ "accessToken": "..." }`, validates the Supabase user, sets the signed Maya session cookie, and returns `{ "success": true }`. |
| `POST` | `/api/maya/stream`                      | First-party Maya session     | Accepts `{ "content": "..." }` with 1–4,000 characters, plus an optional `retryMessageId`, and streams `user`, `delta`, `done`, or `error` SSE events. |
| `POST` | `/api/maya/prepare`                     | First-party Maya session     | Saves the user's message and returns the prompt for a model that the browser calls itself.                                                |
| `POST` | `/api/maya/complete`                    | First-party Maya session     | Saves the reply that such a model wrote.                                                                                                   |
| `GET`  | `/manus-storage/*`                      | First-party Maya session     | Redirects to a signed storage URL for media owned by the signed-in user; other keys return 404.                                          |

Example email-link request:

```bash
curl -X POST http://localhost:3000/api/auth/request-email-verification \
  -H 'Content-Type: application/json' \
  --data '{"email":"person@example.com"}'
```

Example streaming request after completing sign-in in the same browser session:

```bash
curl -N -X POST http://localhost:3000/api/maya/stream \
  -H 'Content-Type: application/json' \
  --data '{"content":"Hello, Maya"}'
```

### tRPC procedures

The client calls these procedures through `/api/trpc`.

| Procedure                                            | Operation | Authentication | Purpose                                                                            |
| ---------------------------------------------------- | --------- | -------------- | ---------------------------------------------------------------------------------- |
| `auth.me`                                            | Query     | Public         | Returns the authenticated user or `null`.                                          |
| `auth.logout`                                        | Mutation  | Public         | Clears the Maya session cookie.                                                    |
| `maya.bootstrap`                                     | Query     | Protected      | Loads recent messages, settings, mood, daily check-ins, and relationship state.    |
| `maya.sendMessage`                                   | Mutation  | Protected      | Stores a message and returns Maya’s non-streamed reply and emotion data.           |
| `maya.processVoiceNote`                              | Mutation  | Protected      | Stores and transcribes a voice note. The client then streams the reply.            |
| `maya.setReaction`                                   | Mutation  | Protected      | Toggles an emoji reaction on a user-owned message.                                 |
| `maya.sendMedia`                                     | Mutation  | Protected      | Stores a validated GIF or sticker message.                                         |
| `maya.memories` / `maya.mood` / `maya.dailyCheckIns` | Query     | Protected      | Reads user-scoped companion history.                                               |
| `maya.openDailyCheckIn`                              | Mutation  | Protected      | Opens or returns a daily check-in for a `YYYY-MM-DD` date.                         |
| `maya.preferences`                                   | Query     | Protected      | Reads the user’s theme and voice-style preferences.                                |
| `maya.updatePreferences`                             | Mutation  | Protected      | Updates theme, voice-style index, and optional display photo.                      |
| `maya.setCompanionTone`                              | Mutation  | Protected      | Selects one of the supported companion tones.                                      |
| `maya.updateSettings` / `maya.replaceSettings`       | Mutation  | Protected      | Changes some settings, or restores a settings file or the defaults.                |
| `maya.setPortrait` / `maya.setWallpaper`             | Mutation  | Protected      | Stores the companion's picture, or a chat wallpaper.                               |
| `maya.saveAi` / `maya.testAi` / `maya.aiModels`      | Mutation  | Protected      | Saves, tries, or lists the models of a user's own AI connection.                   |
| `maya.knowledge`                                     | Query     | Protected      | Returns the knowledge map.                                                         |
| `maya.forgetFact` / `maya.forgetThing`               | Mutation  | Protected      | Removes one fact, or one thing with all its facts.                                 |
| `maya.learnFromPast`                                 | Mutation  | Protected      | Builds the map from earlier messages.                                              |
| `maya.learningPrompts` / `maya.saveLearned`          | Mutation  | Protected      | Lets a model in the browser do the learning.                                       |
| `maya.addMemory` / `maya.forgetMemory`               | Mutation  | Protected      | Adds or removes one memory.                                                        |
| `maya.clearChat` / `maya.forgetEverything`           | Mutation  | Protected      | Deletes messages, or everything learned about the user.                            |
| `maya.exportData`                                    | Mutation  | Protected      | Returns the user's data without API keys.                                          |
| `maya.saveGameSession`                               | Mutation  | Protected      | Persists supported activity state and an optional result.                          |
| `maya.saveYoutubeSession`                            | Mutation  | Protected      | Persists a YouTube co-watch URL, title, and notes.                                 |
| `maya.watchVideo`                                    | Mutation  | Protected      | Transcribes a short clip and, given a frame or question, returns Maya's reaction.  |

Inputs are validated with Zod. The exact contracts are implemented in [`server/routers/maya.ts`](./server/routers/maya.ts). [5]

### Validation limits

| Input               | Limit or accepted values                                                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Text message        | 1–4,000 trimmed characters.                                                                                                                          |
| Voice-note data URL | 32–15,000,000 characters at the procedure boundary; decoded audio must be below 16 MB.                                                               |
| Reaction            | A positive integer message ID and an emoji string of 1–8 characters.                                                                                 |
| Voice style         | Integer from 0 through 9.                                                                                                                            |
| Theme               | `violet`, `rose`, `ocean`, or `sunset`.                                                                                                              |
| Companion tone      | `soft and reassuring`, `playful and cheeky`, `honest and direct`, or `quiet and spacious`.                                                           |
| Game type           | `chess`, `sudoku`, `ticTacToe`, `brainteaser`, `math`, `calendar`, `voice`, `ludo`, `snakesLadders`, `connectFour`, `game2048`, or `wouldYouRather`. |

---

## <a name="project-structure"></a>Project Structure

<details>
<summary>View the main application structure</summary>

```text
MAYA/
├── client/
│   └── src/
│       ├── components/
│       │   ├── MayaCompanion.tsx     # Main signed-in companion experience
│       │   ├── MayaActivities.tsx    # Games and YouTube co-watch
│       │   ├── KnowledgeMap.tsx      # What Maya has learned, as a map or list
│       │   ├── settings/             # Settings sections, including AI model
│       │   ├── games/                # Boards, co-watch, and celebrations
│       │   └── ui/                   # Shared UI primitives
│       ├── lib/mayaGameEngine.ts     # Maya's moves in chess, Ludo, Connect Four and XO
│       ├── lib/mayaTableGames.ts     # Rules and Maya's moves for the table games
│       ├── lib/mayaMoreGames.ts      # The same for five in a row, Mancala, cards, Snake and more
│       ├── pages/Home.tsx            # Home route
│       ├── main.tsx                  # React Query and tRPC bootstrap
│       └── index.css                 # Global visual system
├── drizzle/
│   ├── schema.ts                     # PostgreSQL/Drizzle schema
│   └── 000*.sql                      # Committed migrations
├── server/
│   ├── _core/
│   │   ├── index.ts                  # Express server and HTTP routes
│   │   ├── emailAuth.ts              # Supabase email-link routes
│   │   ├── llm.ts                    # Built-in and user-connected chat models
│   │   ├── safeFetch.ts              # Keeps user-entered addresses off private networks
│   │   ├── sdk.ts                    # Signed email-session verification
│   │   └── voiceTranscription.ts     # Server-side transcription adapter
│   ├── routers/maya.ts               # Protected companion procedures
│   ├── db.ts                          # Supabase data-access helpers
│   ├── mayaStream.ts                  # Streamed chat routes
│   ├── mayaAi.ts                      # Users' own AI connections
│   ├── mayaKnowledge.ts               # Knowledge map learning and recall
│   ├── mayaBrain.ts                   # Prompt, memory, mood, and streaming logic
│   └── *.test.ts                      # Vitest specifications
├── shared/                            # Shared constants and errors
├── .github/workflows/ci.yml           # Type-check, test, and build workflow
├── package.json                        # Scripts and dependencies
├── render.yaml                         # Render deployment service
└── vitest.config.ts                    # Test-runner configuration
```

</details>

---

## <a name="features-and-roadmap"></a>Features and Roadmap

### Implemented

- ✅ Passwordless Supabase email-link sign-in with a signed first-party session cookie.
- ✅ User-scoped messages, memories, mood logs, daily check-ins, preferences, relationship state, activity sessions, and YouTube sessions.
- ✅ Streamed emotional text chat with persisted context.
- ✅ Server-side voice-note transcription and private media storage.
- ✅ Browser voice-call mode and ten playback-style presets.
- ✅ Emoji reactions, GIFs, and stickers, sent by you or by Maya.
- ✅ 29 games and activities. The table games (checkers, Reversi, Mancala, crazy eights, Snake, and the others added with them) keep their place until the games window closes and are not stored in the database.
- ✅ Co-watching for YouTube and local video files, with Maya seeing and hearing the video.
- ✅ Settings for look, personality, voice, chat, games, and data.
- ✅ User-connected AI models, hosted or local.
- ✅ Knowledge map built from conversations.
- ✅ Three levels in the board games, and a celebration for whoever wins.
- ✅ Automatic, light, and dark appearance; keyboard play on every board; layouts for phones, tablets, and large screens.
- ✅ Automated type-check, test, and production-build validation through GitHub Actions.

### Known limitations

Browser speech recognition is not universal. A live demo URL is not declared in the repository, and the deployment manifest is configured for Render rather than a platform-independent container. The repository does not contain a Dockerfile or Kubernetes configuration. [12]

### Roadmap

The repository contains [`game-expansion-plan.md`](./game-expansion-plan.md), which records planned activity, persistence, safety, testing, and release work. Future work should preserve authenticated user scoping, deterministic activity behavior, and the companion safety boundary.

---

## <a name="testing"></a>Testing

Install dependencies and run the repository’s validation commands:

```bash
pnpm check
pnpm test
pnpm build
```

The project uses Vitest for unit and integration-oriented server tests. The default test command does not call live external credentials. To run the optional credential checks, configure the required services and set the relevant flags:

```bash
RUN_EXTERNAL_CREDENTIAL_CHECK=1 pnpm test server/externalCredentials.test.ts
RUN_EXTERNAL_CREDENTIAL_CHECKS=true pnpm test server/supabasePublicConfig.test.ts
```

Format source files with:

```bash
pnpm format
```

The GitHub Actions workflow runs `pnpm check`, `pnpm test`, and `pnpm build` on pushes and pull requests targeting `main`. [13]

---

## <a name="deployment"></a>Deployment

The repository includes a Render web-service manifest at [`render.yaml`](./render.yaml). It uses the following commands:

```bash
pnpm install --frozen-lockfile && pnpm build
pnpm start
```

The production build creates the Vite client output and bundles the Express entrypoint into `dist`. The production server serves the built client and APIs from the same Node process. The Render manifest health-checks `/`, auto-deploys, and requests the production secrets as environment variables. [1] [12]

For another Node hosting provider, configure the same build and start commands, provide the runtime variables listed in [Configuration](#configuration), and expose the selected `PORT`. Run `pnpm db:push` separately wherever schema migrations are managed.

---

## <a name="contributing"></a>Contributing

Contributions are welcome when they preserve typed inputs, authenticated user scoping, privacy boundaries, and the documented companion behavior.

1. Create a focused branch using a prefix such as `feat/`, `fix/`, `docs/`, or `chore/`.
2. Install dependencies with `pnpm install --frozen-lockfile`.
3. Add or update tests when application logic changes.
4. Run `pnpm check`, `pnpm test`, and `pnpm build`.
5. Use an imperative Conventional Commit-style message, such as `feat: add mood journal filters`.
6. Open a pull request describing user impact, validation performed, documentation changes, migration requirements, and security considerations.

See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for the complete workflow and [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) for community expectations.

---

## <a name="security"></a>Security

MAYA uses Supabase email-link verification for identity and protects companion procedures with the server’s `protectedProcedure` middleware. The server verifies the Supabase access token, upserts the user, and issues a signed first-party session cookie. Procedure inputs are validated with Zod, user-owned database operations include the authenticated user ID, and voice-note payloads are limited before transcription. API keys and extra headers that users save are encrypted with AES-256-GCM and bound to their account. Addresses that users enter are checked when connecting, so a hosted server cannot be pointed at a private network. [4] [5] [8]

Keep Supabase secret keys, Groq keys, database URLs, and `JWT_SECRET` in managed environment settings. Never commit credentials, session secrets, or private user content. To report a vulnerability, follow [`SECURITY.md`](./SECURITY.md) and use GitHub’s private vulnerability-reporting path for this repository when available. Do not publish sensitive reproduction details in a public issue.

---

## <a name="license"></a>License

The package manifest declares the project under the **MIT License**. A standalone `LICENSE` file is not currently included, so add the full MIT license text and copyright notice before distributing a formal public release. [6]

---

## <a name="acknowledgments"></a>Acknowledgments

MAYA is built on the React, Express, tRPC, Supabase, Drizzle, Vitest, Tailwind CSS, Chess.js, and Groq ecosystems used by the codebase. The project’s GitHub repository is maintained by [vincenzo-afk](https://github.com/vincenzo-afk).

---

## <a name="support"></a>Support

Use [GitHub Issues](https://github.com/vincenzo-afk/MAYA/issues) for reproducible bugs and feature requests. For security-sensitive reports, follow [`SECURITY.md`](./SECURITY.md) instead of opening a public issue.

<p align="center">
  <a href="#maya">Back to top</a> ·
  <a href="https://github.com/vincenzo-afk/MAYA">GitHub</a> ·
  <a href="https://github.com/vincenzo-afk/MAYA/issues">Issues</a>
</p>

<p align="center">Built with care by <strong>vincenzo-afk</strong>.</p>

## Code References

[1]: ./server/_core/index.ts
[2]: ./server/mayaBrain.ts
[3]: ./drizzle/schema.ts
[4]: ./server/_core/emailAuth.ts
[5]: ./server/routers/maya.ts
[6]: ./package.json
[7]: ./drizzle.config.ts
[8]: ./server/_core/sdk.ts
[9]: ./client/src/components/MayaCompanion.tsx
[10]: ./client/src/components/MayaActivities.tsx
[11]: ./server/db.ts
[12]: ./render.yaml
[13]: ./.github/workflows/ci.yml
