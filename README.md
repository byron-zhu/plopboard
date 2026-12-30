<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/plopboard-logo-dark.svg">
    <img src="media/plopboard-logo.svg" alt="Plopboard" width="420">
  </picture>
</p>

<p align="center"><b>Your work is scattered across Claude and Codex chats. Plopboard turns it into one happy little to-do board,<br>and every task takes you back to the exact chat behind it.</b></p>

<p align="center">
  <a href="https://byron-zhu.github.io/plopboard/"><b>Try it in your browser</b></a> &nbsp;&nbsp;
  <a href="https://github.com/byron-zhu/plopboard/releases/latest"><b>Download for Mac</b></a> &nbsp;&nbsp;
  <a href="https://byron-zhu.github.io/plopboard/plopboard-demo.mp4"><b>Watch the video</b></a> (30 seconds, with sound)
</p>

<p align="center"><img src="media/plopboard-demo.gif" alt="A list of Claude and Codex chats becomes a to-do board: each task drops in as a smiling character, and one click on a task opens the chat it came from" width="800"></p>

<p align="center"><sub>Made-up chats. Writing the list takes about a minute, which is cut out here. The chat window is an illustration: the real app opens your own chat in Claude or Codex.</sub></p>

| 1. Your chats | 2. One board | 3. Back to the chat |
|---|---|---|
| Plopboard finds the Claude Code and Codex chats on your computer. | The ones waiting for you in the Claude app become tasks right away. Say yes once, and Claude Code rewords them and looks through the rest. | One click on a task opens the exact chat behind it. When the chat is finished, so is the task. |

<!-- Room for words from real users: only with their permission, exactly as they said them, with a link. -->

## Why you will like it

- **It fills itself.** Open it, and the Code chats that wait for you in the Claude app are on your board, with no sign-in. Say yes to **Write my list**, and Claude Code also reads the last reply of your other Claude Code and Codex chats from the last two months and writes one plain task per matter, sorted by project. Each task is checked off once its chat is finished.
- **Say it once.** Tap Add, talk, and press **Add to my board** when it reads right. "Email Sam the invoice tomorrow and finish the slides by Friday" becomes two tasks with the right days. Typing works too.
- **Low energy? Start with five minutes.** Claude estimates how long each task takes. Tap 5 min, 15 min, 30 min or 1 h+ at the top of the board to see only tasks that size, and begin with a small one.
- **Get back to the exact chat.** Plopboard finds the Claude Code and Codex conversations on your computer by itself. There is nothing to connect or sign in to. Press **Link a chat** on a task, pick one, and one click opens it again.
- **Finishing feels good.** Every task is a little character that plops in and rolls around. Finished work earns stars, and stars bring new friends. You never lose any.
- **On your phone too.** Choose **Use on your phone**, scan the code, and the same board opens on your phone or tablet over your own Wi-Fi. Tick something off on one and it is done on the other.
- **Chats from Claude's Chat tab too.** They are kept online, so Plopboard cannot see them, but Claude can. Open **Your chats** at the bottom of the board, choose **Bring in those chats too**, then tell Claude whenever you like: "Put the chats that are waiting for me on Plopboard."
- **One click from ChatGPT and Claude in Chrome.** The Plopboard button puts the chat you are looking at on your board, with a link back. See [the button for Chrome](#the-button-for-chrome).
- **Sorted by project.** A task goes to the project its title names. Move one with **Change**, or rename a whole project or join two under **All**. New tasks follow the name you chose.
- **Yours alone.** No account, no analytics and no server of ours. Your board is one file on your computer.

| Your days, planned around the time you have | Your AI chats, in one list |
|---|---|
| <img src="media/plan.png" alt="The Plan page with tasks spread over the coming days"> | <img src="media/chats.png" alt="Your Claude and Codex conversations, newest first, each one tap away from becoming a task"> |

## Quick start

### In your browser

Open [the web version](https://byron-zhu.github.io/plopboard/). It starts with sample tasks. Choose **Start my own board** to clear them and add your own.

A website cannot see the chats on your computer, so the list of your Claude and Codex chats is only in the app. On the web, you can paste the link of a Claude or ChatGPT web chat into any task. Your board is saved in that browser only, and clearing its site data removes it.

### With one command

If you have [Node.js](https://nodejs.org) 22.13 or later and Git, run this in a terminal:

```bash
npx github:byron-zhu/plopboard
```

npm asks once before it downloads Plopboard, then your board opens at http://localhost:4747. Press Ctrl+C to stop it, and run the same command to open it again. Your tasks stay in `~/.plopboard`. To look around with sample tasks first, add `--demo`.

### Mac app

For Macs with Apple silicon and macOS 13.5 or later. Nothing else to install.

1. Download the zip from [Releases](https://github.com/byron-zhu/plopboard/releases/latest), open it, and move **Plopboard** to your Applications folder.
2. Double-click **Plopboard**. macOS stops it the first time and says it could not verify the app. Click **Done**, not **Move to Trash**.
3. Open **System Settings > Privacy & Security**, scroll down to **Security**, and click **Open Anyway** next to Plopboard. Confirm with your password or Touch ID.
4. Your board opens in your browser. From then on, a double-click is enough. To stop it, quit Plopboard from the Dock.

Steps 2 and 3 are there because Apple has not notarized this app yet, so macOS cannot tell you who made it. You need them once for every version you download. If you would like to check the file first, each release lists its SHA-256, and this shows yours:

```bash
shasum -a 256 ~/Downloads/Plopboard-mac-apple-silicon.zip
```

Plopboard does not look for updates by itself. **Version** at the bottom of the board takes you to the newest one. To update, quit Plopboard and replace the app; your tasks stay. To remove it, delete the app and the folder `~/.plopboard`.

### The button for Chrome

It is not in the Chrome Web Store yet, so for now you add it by hand. It works in Chrome and in other browsers that take Chrome extensions, such as Edge.

1. [Download the source](https://github.com/byron-zhu/plopboard/archive/refs/heads/main.zip) and open the zip. Put the folder `button` somewhere it can stay.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose that folder.
3. With Plopboard running, open a chat on chatgpt.com or claude.ai and click the smiley in the toolbar. You can reword the task and pick its project right there, or press **Undo**.

### From the source

You need [Node.js](https://nodejs.org) 22.13 or later. There are no packages to install.

```bash
git clone https://github.com/byron-zhu/plopboard.git
cd plopboard
node server.js
```

## Privacy

Your board is a file on your computer. There is no account, no analytics and no server of ours. The app answers only to your own computer until you turn on **Use on your phone**, and the page's security policy stops it from contacting any other site.

**What it reads.** Plopboard never changes a chat. These are the places on a Mac:

| Folder | What for |
|---|---|
| `~/Library/Application Support/Claude/claude-code-sessions` | Chats in the Claude app: title, folder, time, and whether one waits for you and for what |
| `~/.claude/projects` | Claude Code chats: title, folder and time, or the first request if a chat has no title. The last reply only after you agree to **Write my list** |
| `~/.codex` | The same for Codex chats |
| `~/.plopboard` | Plopboard's own folder: your board in `~/.plopboard/board.json`, the version before it in `board.json.bak`, the key for your phone in `phone.json` while that is on, and the helper for the Claude app once you ask for it |

**What can leave your computer.** Five things, and each has its own switch. The button for Chrome is listed too, to be complete:

| When | Normally | What goes out | Where to |
|---|---|---|---|
| You dictate a task | Only while you record | Your voice | Your browser's speech service. Chrome may use Google unless the language is installed on your device |
| You press **Add to my board** and have Claude Code | On. Start with `--no-ai` to turn it off and sort with simple rules on your computer | The text, today's date and your project names | Claude, through your own Claude Code and plan |
| You let Claude write your list | Off until you say yes. Turn it off again under **Your chats** | Titles, folder names and dates of your recent chats, a shortened last reply of each, and your project names. Once at the start, then only for chats that changed | Claude, through your own Claude Code and plan |
| You ask Claude to put chats on Plopboard | Off until you add the helper to the Claude app | What you say to Claude, and which of the tasks were added or were already there. Nothing else on your board | Claude, through the Claude app |
| You click the button for Chrome | Off until you add it | Nothing. The title and address of that chat go to Plopboard on your own computer | Nowhere |
| You turn on **Use on your phone** | Off | Your board and chat titles | Phones and tablets on your own network that have the link. It does not go over the internet |

When Claude helps, it gets no tools, and the request is not saved as a chat.

**About the phone link.** Only a link with a long random key gets in. Whoever has that link can see and change your board, so treat the code like a password. The connection is not encrypted, so use it on Wi-Fi you trust. **Turn off** closes the door, and the old link stops working.

**About the helper for Claude.** It runs on your computer inside the Claude app and can do one thing: add tasks. It cannot read, change or delete what is on your board, and it contacts nobody. Remove it any time in the Claude app under Settings, Extensions.

**About the button for Chrome.** It acts only when you click it. It reads the title and address of the tab you are on, never the chat itself, and hands them to Plopboard on your computer. To let you pick a project it is told the names of your projects, and nothing else on your board. Plopboard accepts this one extension by its ID and refuses every website and every other extension. The button can add a chat, reword or move what it just added, and undo it.

**The web version** keeps what you add in your browser. It cannot see your chats. GitHub hosts the page, so GitHub sees your visit, as any web host does.

<details>
<summary><b>Good to know</b></summary>

- **Works with chats on this computer.** Cloud tasks and chats on the Claude or ChatGPT websites are not listed. The button for Chrome adds the one you are looking at, the helper for the Claude app can add Claude chats when you ask, and you can paste any https link into a task.
- **The helper needs the Claude desktop app.** Claude looks for your waiting chats with its own search of past chats, which is part of the paid Claude plans. Without it, you can still tell Claude to add the chat you are in or anything else.
- **Claude Code has its own sign-in,** separate from the Claude app. Only **Write my list** and sorting what you dictate use it. If it is signed out, open Terminal, type `claude` and sign in. The rest of Plopboard works without it.
- **Desktop and terminal.** Desktop app chats open in the app. For terminal chats, Plopboard copies the command that resumes them.
- **Waiting chats** are judged by Claude, so now and then one is wrong. Until Claude Code writes them up, they carry the next step the Claude app noted or the name of the chat. Delete it and it does not come back. Something you already finished elsewhere can still show up, because Plopboard only sees the chat. A chat shows up after half an hour of quiet, so the ones you are busy with stay out of the way. Only the app does this, not the web version.
- **Phones and tablets** show the board of your computer, so it has to be awake, with Plopboard running, on the same Wi-Fi. Chats still open on the computer only. To speak a task, use the microphone on the phone's keyboard.
- **Two versions at once.** If an older Plopboard is still running when you open a new one, the new one opens beside it with the same tasks. Quit the old one when you see it in the Dock.
- **App updates.** Claude and Codex do not document how they store conversations or the links that open them, so an update can break this until Plopboard catches up. The code that reads them is in `lib/chats.js`.
- **Tested on macOS with Chrome.** The board also passes our checks in the engines of Safari and Firefox. Windows, Linux and Android phones are not tested yet.
- **Time estimates** come from Claude Code when it is installed. Without it, a task counts as 15 minutes unless you say how long it takes. You can change the time on any task.
- **Dictation** needs a browser with speech recognition, such as Chrome. Speak English, Chinese or Spanish. Plopboard starts with the one your system uses, and you can switch in the Add window. Take your time: nothing is added until you press **Add to my board**. If your microphone is silent, Plopboard tries another one, and you can pick one yourself under the smiley. In other browsers, type or use your computer's own dictation.
- **Limits.** Dictation sorting stops at 6 requests a minute and 60 an hour, so a stuck page cannot use up your Claude plan. After that the simple rules take over. Writing your list stops at 8 times an hour.
- **Options:** `--port 5000`, `--no-open`, `--no-ai`, `--demo`. Folders and the port can also be set in a `.env` file: see `.env.example`. There are no keys to fill in.
- **Build it yourself.** `mac/build.sh` makes the Mac app and needs an official Node.js build and Apple's command line tools. With an Apple Developer ID, `mac/notarize.sh` also signs it and has Apple notarize it. `node web/build.js` makes the web version. `node --test` runs the tests.

</details>

## Feedback

Found a bug or have an idea? [Tell us here](https://github.com/byron-zhu/plopboard/issues/new/choose). If Plopboard makes your day a bit lighter, a star helps other people find it.

## License

Made by [Byron Zhu](https://github.com/byron-zhu).

[MIT](LICENSE). Use it, change it, share it, and keep the copyright notice in your copy. The license covers the code. Please give your own version a different name.

Plopboard is an independent project. It is not affiliated with Anthropic or OpenAI.
