# DMM Group Rolls

A **Request Roll** dialog for the GM, and a roll card in chat that collects everyone's results in one place. Built for D&D 5e on Foundry v14.

- **Request Roll** sits at the bottom of the players list (or above dnd5e's bastion button). Pick actors, groups or pinned favourites, then a save, check, skill, tool, death save, concentration, initiative, rest or dice formula.
- Set a DC, choose how the group's result is judged, and pick the roll mode. Contests put two sides against each other.
- Save the setup as a preset to reuse it.
- On the card, players roll their own rows. The GM can roll any row, clear it, change it to advantage or disadvantage, mark a success or failure by hand, or remove an actor.
- Optionally, group sheet skill checks, saving throws and Tidy 5e's ability checks post this card instead of dnd5e's.

Players' rolls are recorded by the GM's client, so a GM needs to be connected.

## Settings

| Setting | Effect |
|---|---|
| **Use the roll card for group requests** | Group sheet requests post this module's card instead of dnd5e's. Rests keep dnd5e's card. On by default. |
| **Allow players to reroll** | Players can clear, reroll and change advantage on rows for actors they own. The GM always can. Off by default. |

## API

`game.modules.get('dmm-group-rolls').api.requestRoll()` opens the Request Roll dialog, for a macro.

&nbsp;

## Installation

In Foundry's **Add-on Modules** screen, click **Install Module** and paste this manifest URL:

```
https://github.com/jeffwain/dmm-group-rolls/releases/latest/download/module.json
```
