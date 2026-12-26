# Pretty Quick: structure features spec

Dec 26, 2026 · @Matthew · Checked against the repo at `26de0ea`

## Goal

Paste an AI answer, fix its structure in a few clicks, and copy it out clean. The app suggests every fix, and nothing changes until you approve it.

All three features share these rules:

- **One side panel.** It sits left of the editor with two tabs, Suggestions and Outline. A toolbar button shows or hides it, and the choice is remembered, like Preview.
- **One undo step per action.** Ctrl+Z reverses an accepted fix, an Accept all, an Outline edit or an AI rewrite.
- **Code content stays untouched.** These features never check or rewrite code blocks or Mermaid diagrams. A block can move with its section or be indented into a list item. Format is separate: it still tidies embedded code when that setting is Auto.
- **Only real headings count.** Ignore `#` lines in code, HTML, front matter and `$$` math, and headings inside quotes or list items.
- **Auto-copy stays current.** When it is on, the app copies after Format, as it does today, and also after each accepted fix, Outline edit or AI rewrite. Undo does not copy.

## 1. Structure Check

After each Format, including the automatic one on paste, local rules list structure problems in the Suggestions tab. The status bar shows the count, such as “3 suggestions”. Clicking it opens the tab.

| Problem | Suggested fix |
| --- | --- |
| Heading skips a level (H2 to H4) | Raise it, and shift the headings under it to match |
| More than one H1 | Demote every H1 after the first, with its subheadings. No automatic fix if one would pass H6 |
| Bold text alone in its paragraph, used as a heading | Turn all such lines in the section into headings one level below it, as one suggestion. Use H2 if there is no section, and skip sections already at H6 |
| Typed bullets such as •, on separate lines or run together | Turn them into a real Markdown list |
| Numbered list broken by unindented text or code, where the next number continues the list or every item is numbered 1 | Indent that content under its item so the list continues |
| Table row has more cells than the header | Add blank header cells so the extra text shows. No automatic fix if the cause is a `\|` inside inline code |
| Table column is empty, including its header | Remove the column |
| Section has over 300 words before its next heading, not counting code | No automatic fix. Offers AI restructure if it is set up |

Run-together bullets matter because Format joins `• one` and `• two` onto one line when Prose wrap is Never, the current setting. The rule applies when a paragraph starts with •, or has • items after a colon.

Each suggestion shows the line number, the reason, and the text before and after. The buttons are **Accept**, **Dismiss** and **Accept all**. Clicking a suggestion scrolls the editor to it.

**Done when**

- Accepting a fix changes only the lines shown. It does not run Format, so a changed table may need Format to realign.
- Accept all leaves none of the fixable problems it listed, and skips dismissed ones.
- Editing the text refreshes the list, and Accept does nothing if the text has changed since the suggestion was made.
- A dismissed suggestion stays hidden, even if its line number changes, until its text is edited or the document is cleared or fully replaced by a paste.
- A document that starts at H2 is not flagged, because AI answers often do.
- Two separate numbered lists that each start at 1 are not joined, unless every item in the run is numbered 1.

## 2. Outline panel

The Outline tab lists every heading, indented by level, with a word count for each section. A section is a heading plus everything under it, including its subsections. Words are counted as in the status bar.

- **Jump:** click a heading to scroll to it.
- **Move:** drag a section anywhere, or press Alt+Up or Alt+Down to swap it with the section before or after it at the same level under the same parent. The keys work only when the Outline has focus, because the editor already uses them to move lines.
- **Promote or demote:** change the level of a heading and its subheadings together.
- **Delete:** remove the whole section.

These are your own direct edits, so they apply at once without a suggestion to approve.

**Done when**

- Moving a section keeps its text and heading levels exactly as they were. Only blank lines between sections may change.
- Promote is disabled at H1, and demote is disabled if any heading in the section would pass H6.
- Changing the level of an underlined heading (`===` or `---`) converts it to `#` style.
- Text above the first heading stays at the top.
- With no headings, the tab says “No headings yet”.

## 3. AI restructure (optional)

AI handles what rules can’t: sections that are too long or in a confusing order. It is off until you enter a service address and model in Settings, plus an API key if the service needs one. The first version supports any OpenAI-compatible address, which covers many services and models running on your own computer.

1. Pick a section in the Outline, or the whole document.
2. Choose **Shorten**, **Split into sections** or **Reorder**.
3. Review the before and after side by side. The result is already formatted.
4. Choose **Accept** or **Discard**.

**Done when**

- Until it is set up, the app makes no AI requests and hides the AI buttons.
- Only the text you picked and the app’s fixed instructions are sent, and only after you click an action.
- Code blocks are swapped for placeholders before sending and restored afterwards, so AI cannot rewrite them.
- The review warns you if a link, number or code block from the original is missing.
- Accept is disabled if the original text changed while you waited.
- After Accept, Structure Check runs on the document.
- The key is kept in the operating system’s credential store, never in `.prettierrc`, and is never sent back to the page.
- Changing the service address requires entering the key again, so it can’t go to the wrong service.
- A failed or cancelled request leaves the text unchanged and shows a short message.

## Build order

1. **Structure Check:** start with the heading rules, then lists, then tables. This also builds the side panel.
2. **Outline panel:** reuses the panel and the heading detection.
3. **AI restructure:** reuses the Outline to pick sections and Structure Check to verify the result.

## Implementation notes

- **Parser:** use `markdownLanguage.parser` from `@codemirror/lang-markdown`, already in the editor bundle. It runs in the browser and gives exact text positions. It misreads front matter and `$$` math as headings, so mask those first. It also omits empty table cells, so count the delimiters.
- **Rules:** keep each rule as its own small function that takes the parsed text and returns a list of suggestions. One separate function applies an accepted suggestion. Keep both free of page code so `node --test` can cover them, as the Mermaid helpers do.
- **Accept all:** apply one fix, check again, and repeat. Then send the final text to the editor as one change.
- **Undo:** mark every change with `isolateHistory.of('full')`. Without it, CodeMirror can merge actions made within half a second.
- **Layout:** `--split-ratio` and the divider measure the whole workspace. Wrap the editor and preview in their own container so the side panel doesn’t skew them.
- **Status bar:** give the count its own element, because `setStatus` overwrites the message.
- **AI requests:** send them through the local Node server, which holds the key. Store the address and model outside `.prettierrc`, since saving there also triggers Format.
- **Docs:** update the “100% local” wording in `docs/roadmap.md` when AI ships. This fits the opt-in, own-key exception it already allows.

## Still to decide

- **Panel on first launch:** proposed hidden, with the status bar count as the way in. At the default 1280 px window, three columns are tight.
- **Credential store:** Node has no built-in access, so this needs a new dependency or a Windows-only helper. Choose before step 3.
- **Long-section limit:** 300 words is a starting point to tune.
