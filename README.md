# The Dice Monster's Group Rolls

This is a better group roll dialog for the D&D 5e system in Foundry VTT that supports more types of group rolls, to better support 3rd party content creators. Content from Ghostfire Gaming's Drakkenheim setting, KibblesTasty, and Crucible7's Uncharted Journeys, for example, all use checks that aren't supported or are poorly supported by the system and other modules.

Examples of rolls this module supports:
- Roll a Constitution Saving Throw, with a hidden DC of 15
- Roll a Stealth Check at DC 12, needing 3 successes across the group.
- Your party rolls a Constitution Saving Throw at DC 12 against the opposing crew in the bar. You need more successes to win.
- Roll an Arcana Check at DC 15, needing 5 successes across the group, each additional +5 above the DC adds 1 to the total successes.


## Kick off a new group roll

Press the **Request Roll** button that appears down in the player list in the bottom left of the screen. If you have Item Piles installed, it appears just above the Request Trade button.

## 1. Choose Actors
First, choose from Actors, Groups, and Vehicles for your rolls. Specifically letting you quick select actors that are contained within those sheets. Selecting tokens first when opening the dialog selects those actors. Some available shortcuts to make life easier:
- Favorite actors to pin to the top of the list
- Select all members of the Primary Party
- Select the members of a Group or Encounter, or a Vehicle's crew or passengers

After you pick a roll type (outlined below) each actor row will show their bonus for that check.

## 2. Pick the Roll Type
The main types of rolls supported here are:

### Standard roll
Rolling a regular check, save, etc for any number of actors.
- Everyone roll a d20
- Roll a Constitution Saving Throw, with a hidden DC of 12
- Roll a DC 20 Persuasion Check
- Roll a Check with your Mason's Tools

### Group roll
Roll as a group trying to meet a certain number of successes.
- Roll a Stealth Check at DC 12, needing 3 successes across the group.
- Roll an Arcana Check at DC 15, needing 5 successes across the group, each additional +5 above the DC adds 1 to the total successes.

### Contested Roll
Roll between two sets of actors.
- Your party rolls a Constitution Saving Throw at DC 12 against the opposing crew in the bar. You need more successes to win.
- All of you roll an Athletics Check against the dragon's Acrobatics check to stay on its back.

## 3. Set the Roll Criteria
For each roll you can optionally set success criteria:
- DC of the roll, either visible to players or hidden _(all rolls except initiative, concentration, death saves and rests)_
- Number of successes needed _(group rolls)_
- The threshold at which additional successes are counted, for example each +10 above counts as an additional success _(group rolls)_
- Whether the highest total or the most successes wins _(contested rolls)_

Without a DC, a roll decided by successes waits for the GM to mark each row.

## 4. Set the Roll Type
The available roll types are as follows:
- Ability checks
- Saving throws
- Skill checks, and optionally change the Ability used in the check
- Tool checks, displaying tools selected actors have Proficiency with
- Dice roll, either a defined die like a d20 or a formula like 2d6
- Predefined rolls like Death Saves. Rests and death saves are for standard rolls only.

You can also **save any roll you've created** as a preset which will display at the bottom of the Roll Type list under presets.

## 5. Set Roll Visibility
This mirrors chat options and you can roll:
- Visible to players
- Visible to GMs only
- Blind to GMs

## 6. Pre-roll
- Don't roll any die, all happens in the chat card
- Roll all NPCs
- Roll all included actors

## 7. Send to Chat
Once you send the roll, optionally with a note for flavor, players will see actors they own with the ability to roll in chat. Players can only roll actors they own.

GMs can roll all actors in the card and manually override success or failures.

Hovering over the roll result or right clicking a roll row shows you controls to edit the roll. You can optionally disable these controls for players in the module settings.
- Reroll the die
- Roll retroactively at advantage
- Roll retroactively at disadvantage
- Delete the actor from the roll. Right-click works on actors who haven't rolled yet, too.

Death saves can't be changed from the card, because rolling one updates the actor straight away.

Rests use D&D 5e's own rest request card and dialogs instead of this module's card. Only characters and NPCs can rest; for a Group, add its members.

## Settings

| Setting | Effect |
|---|---|
| **Use the roll card for group requests** | Group sheet requests post this module's card instead of dnd5e's. Rests keep dnd5e's card. On by default. |
| **Allow players to reroll** | Players can clear, reroll and change advantage on rows for actors they own. The GM always can. Off by default. |

## Additional functionality I want to support

1. Multi-select to support multiple available checks that players can pick in the chat card. This would support rolls like like "I'd allow an Arcana, Investigation, or History check here."
2. The ability for a GM to edit roll values in the chat card.
3. Ability to hide the type of roll from players, the "do a quick d20 roll for me...no particular reason".

## API

`game.modules.get('dmm-group-rolls').api.requestRoll()` opens the Request Roll dialog, for a macro.

&nbsp;

## Installation

In Foundry's **Add-on Modules** screen, click **Install Module** and paste this manifest URL:

```
https://github.com/jeffwain/dmm-group-rolls/releases/latest/download/module.json
```
