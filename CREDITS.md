# Credits

## Jeff Patton

Storywall is a tool for user story mapping, which Jeff Patton developed and described in his book *User Story Mapping* (O'Reilly). His [Story Mapping plugin for Claude](https://github.com/mrjeffpatton/Story-Mapping-Plugin-Resources) was the main reference while Storywall was built. More of his work is at [jpattonassociates.com](https://jpattonassociates.com).

Storywall is a separate project. Jeff Patton has not reviewed or endorsed it.

### What Storywall takes from his plugin

| Used | Where |
|---|---|
| The words and shape of a map: users, activities, steps, details, a beginning and an end, releases that each have a target outcome | Throughout |
| Writing advice, reworded: start activities and steps with a verb, and avoid vague ones such as "manage" | `src/shared/points.ts` |
| "What goes wrong" as a kind of sticky | `src/shared/model.ts` |
| The layout of his `.storymap.md` file, so that maps can be opened in his plugin | `src/shared/export.ts` |

None of his plugin's code, pictures or documents are in this repository.

The example map in versions up to 22 December 2026 (commit `8f637b4` and earlier) was adapted from his clinic-booking example, with some cards almost word for word, and did not say so. It has been replaced with an original one. The older version is still in the Git history, and his licence applies to what was adapted.

### His licence

> Story Mapping Plugin for Claude and its resources
> Copyright (c) 2026 Jeff Patton (https://jpattonassociates.com)
> Licensed under the Creative Commons Attribution-NonCommercial 4.0 International License (CC BY-NC 4.0).

This is a plain summary, not legal advice. The [full licence](https://creativecommons.org/licenses/by-nc/4.0/legalcode) is what counts.

**You can**, for non-commercial purposes:

- copy and share his material
- adapt it and share the result

**If you share it, you must:**

- name him, and keep his copyright notice
- link to his material and to the licence, and keep its notice that there is no warranty
- say whether you changed anything

**You can't:**

- use his material mainly for commercial advantage or payment without his permission. His README says: "For commercial use, ask Jeff."
- suggest that he endorses you or your work
- add terms or technical locks that stop others using his material as the licence allows
- assume you may use his trademarks or patents, because the licence doesn't cover them

The licence covers his material: the text, pictures, examples and files in his repository. If you want to charge for Storywall, or use it in paid work, ask him first about anything here that came from his plugin.

## Storywall's own code

Storywall was written by Claude (Anthropic) for Kit Macleod.

It is under the [MIT licence](LICENSE), copyright Kit Macleod. Anyone can use, change and share it, including commercially, as long as they keep the copyright and licence notice. It comes with no warranty.

The MIT licence doesn't cover Jeff Patton's material. His own licence, above, still applies to anything that came from it.

## Open source used

[React](https://react.dev), [better-auth](https://www.better-auth.com), [qrcode](https://github.com/soldair/node-qrcode), [docx](https://github.com/dolanmiu/docx), the [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) typeface, [Vite](https://vite.dev), [Vitest](https://vitest.dev), [TypeScript](https://www.typescriptlang.org) and [Wrangler](https://github.com/cloudflare/workers-sdk). Each has its own licence.
