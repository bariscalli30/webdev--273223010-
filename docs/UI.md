# UI checklist

<!-- Exercise 4 hands this in. Tick an item only when you have checked it, and replace
     the "how I checked" line with what you actually did. An unticked box is not a
     failure: it is a gap you then write into READINESS.md. A ticked box you cannot
     demonstrate at the defence is worse than an unticked one. -->

"Modern" is not a style. It is a short list of things a user notices when they are
missing: the screen tells you what is happening, you can get through it with a keyboard,
the text is readable, and nothing jumps around while it loads.

## Layout and typography

- [ ] **One spacing scale and one type scale.** Sizes come from a small set of design tokens, not from numbers typed where they were needed.
  - how I checked: Spacing is consistent on the draft screen, but shared design tokens were not verified.
- [ ] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - how I checked: Tested AI Event Draft at 380, 768 and 1280 px in Chrome DevTools. Other screens were not fully checked.
- [ ] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - how I checked: Layout stability was not measured.

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [ ] **Loading.** Something tells the user the app is working, within about 100 ms.
  - how I checked: Saw Generating suggestion on the draft screen. Timing and other screens were not fully checked.
- [ ] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - how I checked: Opened the empty draft form. Other empty states need checking.
- [ ] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - how I checked: Submitted invalid event details and saw a readable validation message. Other error states need work.
- [ ] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - how I checked: Generated a description and tags successfully. Other success flows were not fully checked.

## Keyboard and accessibility

- [ ] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - how I checked: A complete keyboard-only flow was not tested.
- [ ] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - how I checked: Focus styling exists in the draft screen CSS, but was not tested across all screens.
- [ ] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - how I checked: Contrast was not measured with a contrast tool.
- [ ] **Every input has a label** a screen reader reads, not just placeholder text.
  - how I checked: The draft form has visible input labels. A full screen reader check was not done.
- [ ] **The page has a correct `<title>` and `lang`.**
  - how I checked: The live page title passed the self-check. Not all pages were inspected.
- [ ] **Touch targets are at least 44 pixels.**
  - how I checked: Draft inputs and buttons use a minimum height of 44 px. Other controls need checking.

## The model feature

- [x] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - how I checked: Used network throttling and saw Generating suggestion with a disabled button.
- [x] **It shows when it failed,** and the rest of the screen still works.
  - how I checked: The live app displayed AI unavailable - template used and returned a fallback description.
- [x] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - how I checked: The live result was labelled AI suggestion - review before using.

## Decisions

- [x] **Dark mode, or a written decision not to have one.**
  - what I decided and why: Light mode only, to keep the interface simple for this exercise.

## Evidence

<!-- Screenshots of at least the four states of one screen, and of the model feature
     thinking and failing. A link to them is enough; they do not have to be in the repo. -->


![ui-empty.webp](ui/ui-empty.webp)

![ui-loading.png](ui/ui-loading.png)

![ui-error.png](ui/ui-error.png)

![gemini-production-success.webp](ui/gemini-production-success.webp)

![gemini-production-fallback.webp](ui/gemini-production-fallback.webp)

![responsive-380.webp](ui/responsive-380.webp)

![responsive-768.webp](ui/responsive-768.webp)

![responsive-1280.webp](ui/responsive-1280.webp)
