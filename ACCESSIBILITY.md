# Accessibility

Everybody should be able to use SHALE YEAH, contribute to it and decide about the work of its employees, also with a
screen reader, a keyboard, a voice control, a large font or little time. This page says what works, what does not, and how
to tell us.

**As far as we know, nobody who uses assistive technology has tested this project yet**, and we claim no conformance with a standard. What
stands here was checked by reading the code and the documents on 29 December 2026. If you can test it, you are very welcome.

## What we aim for

- Everything can be done by text and keyboard. Color, sound, a picture or a mouse is never the only way.
- Documents are in plain English, with headings in order, links that say where they lead, and a text for each image.
- Everything that a person has to decide can be read, understood and answered without help from others.
- For web pages we aim at [WCAG 2.2](https://www.w3.org/TR/WCAG22/), level AA. There are none yet. The dashboard
  ([#1254](https://github.com/ryemyster/ShaleYeah/issues/1254)) and the control panel
  ([#832](https://github.com/ryemyster/ShaleYeah/issues/832)) are planned, and both name an accessibility check.

## Where it works

SHALE YEAH has no graphical interface of its own.

| Part | How you use it | What that means |
| --- | --- | --- |
| Commands | A terminal on macOS or Linux. Windows was not tested by us | Plain text, without color, pictures or moving lines. The font, the contrast and the speech are those of your terminal |
| [Chat with an employee](sdk/employee/docs/SERVICE.md) | The command `ask`, any MCP client, or HTTP | The answer is plain text. An MCP client is made by somebody else, and has its own accessibility |
| [Reviews](servers/geowiz/docs/HUMAN_REVIEW.md) | Commands and files | See the barriers below |
| Documents | Markdown on GitHub, or in any editor | GitHub describes [its own accessibility](https://accessibility.github.com/) |

**To hear only the answer:** `ask` writes its steps apart from the answer. Put `2>/dev/null` at the end of the command, and only
the answer is left. Errors are then hidden too, so leave it away if nothing comes.

An answer that takes long is not lost. The employee goes on working, and `status` shows the answer later.

## Known barriers

| Barrier | Who it affects | What helps today |
| --- | --- | --- |
| About 60 diagrams have no description for a screen reader | People who cannot see them | The text around a diagram often says the same, and we have not checked each one. Ask us, and we describe it |
| A review is one long JSON file, and the decision needs a code of 64 characters | People who use a screen reader or a voice control, and people with difficulties in reading or typing | Copy the code from the file with a command. A review page is planned with [#1295](https://github.com/ryemyster/ShaleYeah/issues/1295) |
| `tasks`, `status` and `reviews` answer in JSON | The same people | Ask the employee for it in words, for example "Where does my review stand?" |
| A decision has a time limit. The operator sets it, up to 24 hours | People who need more time | Ask the operator for the longest time. If it ends, the work can be submitted again |
| Some tables are wide, or have much text in a cell | People with a large font or a screen reader | Read the file as text |
| Many words come from geology, engineering, law and finance | People who are new to them, or who read English as another language | Ask an employee for a simple explanation |
| Everything is in English | People who read another language | An employee can be asked in another language. We have not tested how good that is |

## Report a barrier

- [Open a report](https://github.com/ryemyster/ShaleYeah/issues/new?template=accessibility_barrier.yml). Three short questions are enough. You
  do not need to know the cause, and you do not need to say anything about your health.
- If you do not want to write in public, or if the form is itself a barrier, write to support@ascendvent.life.

A barrier is treated like any other mistake: one that keeps somebody from using the project or from deciding comes first. One
maintainer looks after the project, so we promise no time. If we cannot repair something soon, we say so, look for another way
together with you, and add it to the list above.

## For contributors

- Give each image a text that says what it shows. Write links that say where they lead, and do not skip a heading level.
  `pnpm test:ci` checks these three rules.
- Say in the text what a diagram shows. A new Mermaid diagram also gets a title and a description for screen readers:

  ```text
  flowchart LR
    accTitle: How a finding is saved
    accDescr: The employee drafts a finding, a person approves it, and only then the server saves it.
    draft["Draft"] --> review["A person decides"] --> saved["Saved"]
  ```

- Never let color or an emoji alone carry a meaning.
- A command writes its result as text, says what went wrong in words, and works without a mouse, a picture or a time limit
  that nobody can change.
- A web page can be used with the keyboard alone and with a screen reader, in light and dark, and at 200 percent. Say in the pull
  request how you tested it.
- If you find a barrier that you cannot repair, add it to the list on this page.

## Who looks after this page

The maintainer. It is read again before each release, and whenever a new way to use the project is added. Last look: 29 December 2026.
