# Woordpad

Afrikaans word puzzle. You spell words by dragging through letters on a board. The app is a progressive web app: it can be installed, opened offline after one visit, and updated from Settings.

## Playing

- **Vlak** is the level number.
- On the first level, before anything is found, the screen says **Sleep oor die letters.**
- The word list is blank tiles. The number of tiles is the word length. Words are ordered by length, then A to Z in Afrikaans.
- Drag across neighbouring letters. The path may turn. It may not move diagonally, jump, or use the same tile twice in one word.
- A doubled letter, such as the two o’s in *boom*, needs two separate tiles.
- Letters with accents are different letters.
- Lift your finger on the path that spells a listed word. The blanks fill in. You can find the words in any order.
- A wrong path of three or more letters flashes and clears.
- Dragging back onto the previous tile undoes that step.
- Each tile shows how many unsolved listed words still need it. When that count reaches zero, the tile becomes a hole and can no longer be used.
- When every listed word is found, **Volgende** starts the next level.

## Hint

**Wenk** picks an unsolved word at random and reveals its first letter. The next press reveals the next letter of that same word. After the word is fully shown, the next press picks another unsolved word.

## Words that are not on the list

A path of three or more letters that is a real Afrikaans word, but not one of this level’s words, is counted as an extra find.

- The word appears briefly beside the counter at the bottom left.
- The number at the bottom left is how many extras you have found on this level.
- An extra find does not fill a blank and does not use up a tile.
- A path that spells a listed word, but not along that word’s real path, is rejected. It is not counted as an extra.

## Meanings

A solved word that has a definition gets an **i** after it.

- The card shows up to three senses.
- Afrikaans is upright. English is italic, under the Afrikaans line.
- The card scrolls on its own. Touches do not move the board behind it.
- Close it with **×** or by tapping the dim area outside the card.

## Levels

Levels are built on the device. The same level number always gives the same board.

| Levels | Listed words | Longest word |
| --- | --- | --- |
| 1–2 | 3 | 4 letters |
| 3–4 | 4 | 4 letters |
| 5 | 5 | 4 letters |
| 6–10 | 5 | 5 letters |
| 11–15 | 5 | 6 letters |
| 16–20 | 5 | 7 letters |
| 21 and later | 5 | 8 letters |

One slot on every level is reserved for the next word that is due. Words come due in frequency order, and a longer word waits until the level allows its length. That is what makes the whole list appear, instead of the overlap rule always picking the same common words. A second slot is a rarer word chosen by the level's randomiser. The same level number still builds the same board.

## What is remembered

Progress is stored in the browser, not in an account. It keeps the level, found words, the current hint, and extra words. Sync and update reloads the app but does not clear this.

The scoreboard at the top left shows the level, unique extra words, and hints used.

## Settings

The gear at the top right opens Settings.

- **Version** is the app’s semantic version, `major.minor.patch`. It starts at 1.0.0. Every production build, including a publish, raises the patch number and tags that version in git, for example `v1.0.1`. A minor or major bump is done by hand when the change calls for it.
- **Sync / update app** needs a network connection. It clears the saved offline copy, drops the installed service worker, and loads the published app again. Progress stays. With no connection the card says **No connection**.

## Installed app

- Add it to the home screen from the browser. It opens full screen as Woordpad.
- Icons: 192 and 512 for Android, a separate maskable 512 so the launcher can crop it, a 180 Apple touch icon, and a small tab icon.
- iPhone gets a launch picture matched to the phone size. The launch colour is the board blue, `#17639A`.
- After one online visit, a later visit with no network shows an offline splash: **Geen netwerk nie.**
- Pictures and scripts are kept on the device. The page itself is loaded from the network when there is one.

## Vocabulary

726 common Afrikaans words. A word is included only if it is at least three letters and has a meaning.

- Frequency order: [Lector Afrikaans word frequency list](https://lector.dev/free/afrikaans-frequency-list/), CC BY-SA 4.0.
- Spelling: Translate.org.za Afrikaans word list, LGPL.
- Meanings: Wiktionary, Afrikaans definition and English gloss, CC BY-SA.

The credit line at the bottom of the screen names the same sources.
