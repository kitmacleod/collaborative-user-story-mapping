# The agent layer

Use this when an AI agent, such as Claude, will do some of the steps on your map. It adds the things people need to agree before an agent starts work. It is off on every map until the host turns it on, and the rest of Storywall works the same without it.

![The agent layer on the shared screen, asking the room about one gap](agent-layer.png)

## Turn it on or off

The host opens **Settings**, ticks **Plan which steps an AI agent does**, and saves. It applies to that map only, on every screen.

Turning it off hides the layer from the screens, the files and the phones. Nothing is deleted, so turning it on again brings everything back.

## In the workshop

1. **Map the story first**, as usual, without thinking about agents.
2. **Turn the layer on.** Every step starts as done by a person.
3. **Choose who does each step.** The host clicks a step and picks Person, Agent or Both. For an agent, also choose how far it may go:

   | Choice | What it means |
   |---|---|
   | Prepare | It gets things ready. A person decides. This is the starting choice. |
   | Recommend | It suggests what to do. A person decides. |
   | Decide | It acts on its own, within the guardrails. |

4. **Fill the gaps.** Each agent step needs four things:

   | Row | The question phones show |
   |---|---|
   | Goal | What does a good result look like? |
   | Guardrail | What must the agent never do? |
   | Hand-off | When does a person take over? |
   | Recovery | What should it do when something goes wrong? |

   The host clicks **Ask the room** on a gap. Phones turn to that question, people speak their answers, and the answers land in the right place. **Next gap** moves on. If someone is halfway through a sticky, their phone waits until they finish it.

More than one answer is fine: a step can have several guardrails. As with other stickies, each holds one point, and only its author or the host can reword or delete it.

## Give it to an agent

**Download for an agent**, in the side panel, saves the story map file (`.storymap.md`). It is the same file as in Settings, with the agent's part added. Put it in the project's GitHub repository or attach it to a chat.

The file tells the agent which steps are its own, how far it may go, and what was agreed. Anything not agreed is listed near the top, with an instruction not to start those steps. No AI writes the file: it holds the room's own words and some fixed instructions.

**Guardrails are instructions, not locks.** An agent can misread or ignore them. Whoever sets it up must also limit what it has permission to do. For "never publish", don't give it an account that can publish.

## What it doesn't do

- The [workshop report](workshop-report.md) leaves agent rules out of its counts and quotes, and says so.
- Agent rules can't be voted on or sorted into themes.
- Storywall checks that each row has something in it, not that it is a good rule.
- It hasn't been used in a real workshop yet, or tested with an agent working from the file.
