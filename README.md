# The Dice Monster's Group Rolls

I wanted to make a better group roll dialog for the D&D 5e system in Foundry VTT that supports more types of group rolls and better supports 3rd party content creators. Content from Ghostfire Gaming's Drakkenheim setting, KibblesTasty, and Cubicle 7's Uncharted Journeys, for example, all use checks that aren't supported or are poorly supported by the system and other modules.

Examples of rolls this module supports:
- Roll a Constitution Saving Throw, with a hidden DC of 15
- Roll a Stealth Check at DC 12, needing 3 successes across the group.
- Your party rolls a Constitution Saving Throw at DC 12 against the opposing crew in the bar. You need more successes to win.
- Roll an Arcana Check at DC 15, needing 5 successes across the group, each additional +5 above the DC adds 1 to the total successes.

<img width="1408" height="987" alt="The Request Roll window, with three actors selected for a Charisma check" src="https://raw.githubusercontent.com/jeffwain/dmm-group-rolls/main/readme/request-roll-window.png" />

## Installation

In Foundry's **Add-on Modules** screen, click **Install Module** and paste this manifest URL:

```
https://github.com/jeffwain/dmm-group-rolls/releases/latest/download/module.json
```

Requires Foundry v14 and the D&D 5e system 6.0.6 or later.

&nbsp;

## Share your feedback

You can find me around the community as hightouch, and I'm the designer working with kgar on [Tidy Sheets](https://github.com/kgar/foundry-vtt-tidy-5e-sheets). If you find my little slice of the internet useful [I do like coffee (Ko-fi)](https://ko-fi.com/hightouch).

&nbsp;

## Kick off a new group roll

Press the **Request Roll** button that appears down in the player list in the bottom left of the screen. If you have Item Piles installed, it appears just above the Request Trade button.

&nbsp;

## 1. Choose Actors
First, choose from Actors, Groups, and Vehicles for your rolls. Specifically letting you quick select actors that are contained within those sheets. Selecting tokens first when opening the dialog selects those actors. Some available shortcuts to make life easier:
- Favorite actors to pin to the top of the list
- Select all members of the Primary Party
- Select the members of a Group or Encounter, or a Vehicle's crew or passengers

After you choose what to roll (step 4) each actor row will show their bonus for that check.

<img width="1414" height="319" alt="A vehicle selected in the actor list, with an offer to add its crew instead" src="https://raw.githubusercontent.com/jeffwain/dmm-group-rolls/main/readme/choose-actors.png" />

&nbsp;

## 2. Pick the Roll Type
The main types of rolls supported here are:

### Standard roll
Rolling a regular check, save, etc for any number of actors.
- Everyone roll a d20
- Roll a Constitution Saving Throw, with a hidden DC of 12
- Roll a DC 20 Persuasion Check
- Roll a Check with your Mason's Tools

<img width="1020" height="133" alt="A standard Stealth check with a hidden DC of 15" src="https://raw.githubusercontent.com/jeffwain/dmm-group-rolls/main/readme/standard-roll.png" />

### Group roll
Roll as a group trying to meet a certain number of successes.
- Roll a Stealth Check at DC 12, needing 3 successes across the group.
- Roll an Arcana Check at DC 15, needing 5 successes across the group, each additional +5 above the DC adds 1 to the total successes.

<img width="1021" height="141" alt="A group Intelligence check at DC 12 that needs 3 successes in total" src="https://raw.githubusercontent.com/jeffwain/dmm-group-rolls/main/readme/group-roll.png" />

### Contested Roll
Roll between two sets of actors.
- Your party rolls a Constitution Saving Throw at DC 12 against the opposing crew in the bar. You need more successes to win.
- All of you roll an Athletics Check against the dragon's Acrobatics check to stay on its back.

<img width="1012" height="253" alt="A contested roll of Performance against Insight, won by total successes" src="https://raw.githubusercontent.com/jeffwain/dmm-group-rolls/main/readme/contested-roll.png" />

&nbsp;

## 3. Set the Roll Criteria
For each roll you can optionally set success criteria:
- DC of the roll, either visible to players or hidden _(all rolls except initiative, concentration, death saves and rests)_
- Number of successes needed _(group rolls)_
- The threshold at which additional successes are counted, for example each +10 above counts as an additional success _(group rolls)_
- Whether the highest total or the most successes wins _(contested rolls)_

Without a DC, a roll decided by successes waits for the GM to mark each row.

&nbsp;

## 4. Choose What to Roll
You can choose from:
- Ability checks
- Saving throws
- Skill checks, and optionally change the Ability used in the check
- Tool checks, displaying tools selected actors have Proficiency with
- Dice roll, either a defined die like a d20 or a formula like 2d6
- Predefined rolls like Death Saves. Rests and death saves are for standard rolls only.

You can also **save any roll you've created** as a preset which will display at the bottom of the list under **Presets**.

To let players choose between several checks or saves in the chat card, `Shift`-click or use the multiselect button to select several from the list (e.g. "Roll an Insight, History, or Arcana check.").

<img width="1026" height="598" alt="The list of saves, checks, skills, tools, dice and saved presets" src="https://raw.githubusercontent.com/jeffwain/dmm-group-rolls/main/readme/roll-options-and-presets.png" />
<img width="1152" height="322" alt="Arcana, Insight and Nature selected together, for players to choose between" src="https://raw.githubusercontent.com/jeffwain/dmm-group-rolls/main/readme/multiple-skills.png" />

&nbsp;

## 5. Set Roll Visibility
This mirrors chat options and you can roll:
- Visible to players
- Visible to GMs only
- Blind to GMs

Turn on **Hide roll type from players** to keep what the roll is for a secret, so players only see that they're rolling a d20. It works for a single check, save or other d20 roll. Hover over the **What will a player see?** icon next to the roll to preview what players will see in chat.

&nbsp;

## 6. Choose the Resolution
- **Roll in Chat**: nothing is rolled yet, everyone rolls from the chat card
- **Roll NPCs**: roll right away for actors no player owns
- **Roll All**: roll right away for every actor

&nbsp;

## 7. Send to Chat
Once you send the roll, optionally with a note for flavor, players will see actors they own with the ability to roll in chat. Players can only roll actors they own.

GMs can roll all actors in the card and manually override success or failures.

Hovering over the roll result or right clicking a roll row shows you controls to edit the roll. Only GMs have these controls by default, but you can let players use the first three on actors they own in the module settings.
- Reroll the die
- Roll retroactively at advantage or disadvantage
- Clear the roll, so it can be rolled again
- Edit the result by hand _(GM only, right-click)_
- Remove the actor from the roll _(GM only)_

Right-click to edit or remove works on actors who haven't rolled yet, too.

Death saves can't be changed from the card, because rolling one updates the actor straight away.

Rests use D&D 5e's own rest request card and dialogs instead of this module's card. Only characters and NPCs can rest; for a Group, add its members.

<img width="444" height="547" alt="A finished contested roll in chat, showing each result and the winning side" src="https://raw.githubusercontent.com/jeffwain/dmm-group-rolls/main/readme/contested-result-card.png" />
<img width="454" height="397" alt="A roll card in chat where each actor picks Insight, Arcana or Nature" src="https://raw.githubusercontent.com/jeffwain/dmm-group-rolls/main/readme/choice-roll-card.png" />
<img width="280" height="306" alt="The right-click menu for a roll, with edit, reroll, advantage, clear and remove" src="https://raw.githubusercontent.com/jeffwain/dmm-group-rolls/main/readme/row-context-menu.png" />
<img width="436" height="114" alt="The buttons that appear over a roll result" src="https://raw.githubusercontent.com/jeffwain/dmm-group-rolls/main/readme/row-buttons.png" />


&nbsp;

## Settings

| Setting | Effect |
|---|---|
| **Use the roll card for group requests** | Group sheet requests post this module's card instead of dnd5e's. Rests keep dnd5e's card. On by default. |
| **Allow players to reroll** | Players can clear, reroll and change advantage on rows for actors they own. The GM always can. Off by default. |

&nbsp;

## API

`game.modules.get('dmm-group-rolls').api.requestRoll()` opens the Request Roll dialog, for a macro.

&nbsp;

## Disclaimers and other notes

I wrangle CSS and I can do some frontend dev, but unlike Tidy my modules like this are heavily AI-assisted. I fully agree with concerns about AI, but for development I think it's a win to make easily maintainable tools that benefit the community that *don't* burn out community developers and lead to version abandonment in Foundry. If your art is code 🫶, but mine is trying my best to make great UI. Don't use AI for artwork. Make a bad poster or icon instead.
