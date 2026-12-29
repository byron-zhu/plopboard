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

<p align="center"><img src="media/plopboard-demo.gif" alt="Tasks fall onto the board as smiling characters, a 5-minute task is picked by time and finished, and one click opens the Codex chat behind a task" width="800"></p>

<p align="center"><sub>Sample tasks. The chat window is an illustration: the real app opens your own chat in Claude or Codex.</sub></p>

## Why you will like it

- **Say it once.** Tap Add, talk, and press **Add to my board** when it reads right. "Email Sam the invoice tomorrow and finish the slides by Friday" becomes two tasks with the right days. Typing works too.
- **Low energy? Start with five minutes.** Claude estimates how long each task takes. Tap 5 min, 15 min, 30 min or 1 h+ at the top of the board to see only tasks that size, and begin with a small one.
- **Get back to the exact chat.** Plopboard finds the Claude Code and Codex conversations on your computer by itself. There is nothing to connect or sign in to. Press **Link a chat** on a task, pick one, and one click opens it again.
- **Finishing feels good.** Every task is a little character that plops in and rolls around. Finished work earns stars, and stars bring new friends. You never lose any.
- **Yours alone.** No account, no analytics and no server of ours. Your board is one file on your computer.

| Your days, planned around the time you have | Your AI chats, in one list |
|---|---|
| <img src="media/plan.png" alt="The Plan page with tasks spread over the coming days"> | <img src="media/chats.png" alt="The Chats page with Claude and Codex conversations, newest first"> |

## Quick start

### In your browser

Open [the web version](https://byron-zhu.github.io/plopboard/). It starts with sample tasks. Choose **Start my own board** to clear them and add your own.

A website cannot see the chats on your computer, so the list of your Claude and Codex chats is only in the app. On the web, you can paste the link of a Claude or ChatGPT web chat into any task. Your board is saved in that browser only, and clearing its site data removes it.

### Mac app

For Macs with Apple silicon and macOS 13.5 or later. Nothing else to install.

1. Download the zip from [Releases](https://github.com/byron-zhu/plopboard/releases/latest) and open it.
2. Double-click **Plopboard**. The first time, macOS says it could not verify the app, because Apple has not notarized this build yet. Click **Done**, not **Move to Trash**.
3. Open **System Settings > Privacy & Security**, scroll down to **Security**, and click **Open Anyway** next to Plopboard. Confirm with your password or Touch ID.
4. Your board opens in your browser. From then on, a double-click is enough. To stop it, quit Plopboard from the Dock.

### From the source

You need [Node.js](https://nodejs.org) 22.13 or later. There are no packages to install.

```bash
git clone https://github.com/byron-zhu/plopboard.git
cd plopboard
node server.js
```

Your board opens at http://localhost:4747. To look around with sample tasks first, run `node server.js --demo`.

## Privacy

- The app runs only on your computer and answers only to your computer. The page's security policy stops it from contacting any other site.
- It reads the titles, folder names and times of your conversations. A chat without a title is named after its first request. It never changes a conversation.
- Your board is `~/.plopboard/board.json`, with the previous version next to it as `board.json.bak`. Linked chat titles are saved there too.
- Only dictation can involve an online service, and only when you use it:
  - Your browser turns speech into text. Chrome may send the audio to Google unless the language is installed on your device.
  - If Claude Code is installed, the text, today's date and your project names go to Claude, using your own plan. Claude gets no tools and the request is not saved as a chat. Start with `--no-ai` to sort on your computer with simple rules instead.

The web version has no account and no server of ours either. What you add there stays in your browser.

<details>
<summary><b>Good to know</b></summary>

- **Works with chats on this computer.** Cloud tasks and chats on the Claude or ChatGPT websites are not listed. You can paste any https link into a task instead.
- **Desktop and terminal.** Desktop app chats open in the app. For terminal chats, Plopboard copies the command that resumes them.
- **App updates.** Claude and Codex do not document how they store conversations or the links that open them, so an update can break this until Plopboard catches up. The code that reads them is in `lib/chats.js`.
- **Tested on macOS with Chrome.** The board also passes our checks in the engines of Safari and Firefox. Windows and Linux are not tested yet.
- **Time estimates** come from Claude Code when it is installed. Without it, a task counts as 15 minutes unless you say how long it takes. You can change the time on any task.
- **Dictation** needs a browser with speech recognition, such as Chrome. Speak English, Chinese or Spanish. Plopboard starts with the one your system uses, and you can switch in the Add window. Take your time: nothing is added until you press **Add to my board**. If your microphone is silent, Plopboard tries another one, and you can pick one yourself under the smiley. In other browsers, type or use your computer's own dictation.
- **Limits.** Dictation sorting stops at 6 requests a minute and 60 an hour, so a stuck page cannot use up your Claude plan. After that the simple rules take over.
- **Options:** `--port 5000`, `--no-open`, `--no-ai`, `--demo`. Folders and the port can also be set in a `.env` file: see `.env.example`. There are no keys to fill in.
- **Build it yourself.** `mac/build.sh` makes the Mac app and needs an official Node.js build and Apple's command line tools. `node web/build.js` makes the web version. `node --test` runs the tests.

</details>

## Feedback

Found a bug or have an idea? [Tell us here](https://github.com/byron-zhu/plopboard/issues/new/choose). If Plopboard makes your day a bit lighter, a star helps other people find it.

## License

Made by [Byron Zhu](https://github.com/byron-zhu).

[MIT](LICENSE). Use it, change it, share it, and keep the copyright notice in your copy. The license covers the code. Please give your own version a different name.

Plopboard is an independent project. It is not affiliated with Anthropic or OpenAI.
